// 主逻辑文件

let productInfo = null;
let selectedImages = new Set();

// 页面加载时获取商品信息
document.addEventListener('DOMContentLoaded', async () => {
    try {
        // 获取当前活动标签页
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        
        // 检查是否在Temu网站
        if (!tab.url || !tab.url.includes('temu.com')) {
            showStatus('请在Temu商品页面使用此扩展', 'error');
            document.getElementById('productInfo').innerHTML = 
                '<p style="color: #dc3545;">⚠️ 请先打开Temu商品页面</p>';
            return;
        }

        // 向内容脚本发送消息获取商品信息
        chrome.tabs.sendMessage(tab.id, { action: 'getProductInfo' }, (response) => {
            if (chrome.runtime.lastError) {
                showStatus('无法获取商品信息，请刷新页面后重试', 'error');
                return;
            }

            if (response) {
                productInfo = response;
                displayProductInfo();
                displayImages();
            } else {
                showStatus('未找到商品信息', 'error');
            }
        });
    } catch (error) {
        console.error('Error:', error);
        showStatus('发生错误: ' + error.message, 'error');
    }
});

// 显示商品信息
function displayProductInfo() {
    const productInfoDiv = document.getElementById('productInfo');
    productInfoDiv.innerHTML = `
        <p class="product-title">${productInfo.title || '未找到标题'}</p>
        <p class="product-url">${productInfo.url}</p>
    `;
}

// 显示图片列表
function displayImages() {
    const imageListDiv = document.getElementById('imageList');
    
    if (!productInfo.images || productInfo.images.length === 0) {
        imageListDiv.innerHTML = '<p class="loading">未找到商品图片</p>';
        return;
    }

    imageListDiv.innerHTML = '';
    
    // 初始化所有图片为选中状态
    productInfo.images.forEach((imgUrl, index) => {
        selectedImages.add(index);
        
        const imageItem = document.createElement('div');
        imageItem.className = 'image-item';
        
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = true;
        checkbox.dataset.index = index;
        checkbox.addEventListener('change', handleImageSelect);
        
        const preview = document.createElement('img');
        preview.src = imgUrl;
        preview.className = 'image-preview';
        preview.onerror = function() {
            this.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="60" height="60"%3E%3Crect fill="%23ddd" width="60" height="60"/%3E%3Ctext x="50%25" y="50%25" text-anchor="middle" dy=".3em" fill="%23999" font-size="10"%3E图片加载失败%3C/text%3E%3C/svg%3E';
        };
        
        const info = document.createElement('div');
        info.className = 'image-info';
        
        const name = document.createElement('div');
        name.className = 'image-name';
        name.textContent = `图片 ${index + 1}`;
        
        const size = document.createElement('div');
        size.className = 'image-size';
        size.textContent = '点击下载查看';
        
        info.appendChild(name);
        info.appendChild(size);
        
        imageItem.appendChild(checkbox);
        imageItem.appendChild(preview);
        imageItem.appendChild(info);
        
        imageListDiv.appendChild(imageItem);
    });
}

// 处理图片选择
function handleImageSelect(e) {
    const index = parseInt(e.target.dataset.index);
    if (e.target.checked) {
        selectedImages.add(index);
    } else {
        selectedImages.delete(index);
    }
    
    // 更新全选状态
    updateSelectAllState();
}

// 全选/取消全选
document.getElementById('selectAll').addEventListener('change', (e) => {
    const checkboxes = document.querySelectorAll('#imageList input[type="checkbox"]');
    checkboxes.forEach(checkbox => {
        checkbox.checked = e.target.checked;
        const index = parseInt(checkbox.dataset.index);
        if (e.target.checked) {
            selectedImages.add(index);
        } else {
            selectedImages.delete(index);
        }
    });
});

// 更新全选按钮状态
function updateSelectAllState() {
    const checkboxes = document.querySelectorAll('#imageList input[type="checkbox"]');
    const allChecked = checkboxes.length > 0 && Array.from(checkboxes).every(cb => cb.checked);
    document.getElementById('selectAll').checked = allChecked;
}

// 下载图片
document.getElementById('downloadBtn').addEventListener('click', async () => {
    if (!productInfo || selectedImages.size === 0) {
        showStatus('请至少选择一张图片', 'error');
        return;
    }

    const btn = document.getElementById('downloadBtn');
    btn.disabled = true;
    btn.textContent = '下载中...';
    
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        let downloadCount = 0;
        const total = selectedImages.size;
        
        // 清理商品标题作为文件名
        const safeTitle = (productInfo.title || '商品').replace(/[<>:"/\\|?*]/g, '_').substring(0, 50);
        
        for (const index of selectedImages) {
            const imgUrl = productInfo.images[index];
            const filename = `${safeTitle}_${index + 1}.jpg`;
            
            try {
                await chrome.downloads.download({
                    url: imgUrl,
                    filename: `Temu/${safeTitle}/${filename}`,
                    saveAs: false
                });
                downloadCount++;
            } catch (error) {
                console.error(`下载图片 ${index + 1} 失败:`, error);
            }
        }
        
        showStatus(`成功下载 ${downloadCount}/${total} 张图片`, 'success');
    } catch (error) {
        console.error('下载错误:', error);
        showStatus('下载失败: ' + error.message, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '下载选中图片';
    }
});

// 保存标题到TXT文件
document.getElementById('saveTitleBtn').addEventListener('click', async () => {
    if (!productInfo || !productInfo.title) {
        showStatus('未找到商品标题', 'error');
        return;
    }

    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const content = `商品标题: ${productInfo.title}\n商品链接: ${productInfo.url}\n保存时间: ${new Date().toLocaleString('zh-CN')}\n`;
        
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        
        const safeTitle = productInfo.title.replace(/[<>:"/\\|?*]/g, '_').substring(0, 50);
        const filename = `Temu/${safeTitle}/商品信息.txt`;
        
        await chrome.downloads.download({
            url: url,
            filename: filename,
            saveAs: false
        });
        
        showStatus('标题已保存到TXT文件', 'success');
        
        // 清理URL对象
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
        console.error('保存错误:', error);
        showStatus('保存失败: ' + error.message, 'error');
    }
});

// 复制快捷链接
document.getElementById('copyLinkBtn').addEventListener('click', async () => {
    if (!productInfo || !productInfo.url) {
        showStatus('未找到商品链接', 'error');
        return;
    }

    try {
        // 创建快捷链接（清理参数的基础URL）
        const shortUrl = productInfo.url;
        
        // 使用Clipboard API复制
        await navigator.clipboard.writeText(shortUrl);
        showStatus('快捷链接已复制到剪贴板', 'success');
    } catch (error) {
        // 降级方案：使用传统方法
        try {
            const textArea = document.createElement('textarea');
            textArea.value = productInfo.url;
            textArea.style.position = 'fixed';
            textArea.style.opacity = '0';
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
            showStatus('快捷链接已复制到剪贴板', 'success');
        } catch (err) {
            console.error('复制错误:', err);
            showStatus('复制失败，请手动复制链接', 'error');
        }
    }
});

// 显示状态消息
function showStatus(message, type = 'info') {
    const statusDiv = document.getElementById('status');
    statusDiv.textContent = message;
    statusDiv.className = `status ${type}`;
    
    // 3秒后自动隐藏成功和信息消息
    if (type === 'success' || type === 'info') {
        setTimeout(() => {
            statusDiv.className = 'status';
            statusDiv.textContent = '';
        }, 3000);
    }
}

