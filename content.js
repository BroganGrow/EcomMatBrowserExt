// 内容脚本：从Temu页面提取商品信息

function extractProductInfo() {
    const info = {
        title: '',
        url: window.location.href.split('?')[0], // 清理URL参数，只保留基础链接
        images: []
    };

    // 提取商品标题
    // 尝试多种可能的选择器
    const titleSelectors = [
        'h1[data-testid="product-title"]',
        'h1.product-title',
        'h1',
        '[data-testid="product-name"]',
        '.product-name',
        'h1[class*="title"]'
    ];

    for (const selector of titleSelectors) {
        const element = document.querySelector(selector);
        if (element && element.textContent.trim()) {
            info.title = element.textContent.trim();
            break;
        }
    }

    // 如果没有找到标题，尝试从页面其他位置获取
    if (!info.title) {
        const metaTitle = document.querySelector('title');
        if (metaTitle) {
            info.title = metaTitle.textContent.trim();
        }
    }

    // 提取商品主图
    // 优先查找商品主图区域（通常在主图轮播或缩略图区域）
    const imageSet = new Set(); // 使用Set避免重复
    
    // 策略1: 针对Temu特定结构 - 查找主图gallery容器
    const temuGallerySelectors = [
        '[class*="goodsDetailInfo"]',
        '[class*="goods-gallery"]', 
        '[class*="GoodsImage"]',
        '[class*="productImage"]',
        '[class*="ImageCarousel"]',
        '[class*="MainImage"]',
        '[class*="ProductGallery"]',
        '[data-testid*="gallery"]',
        // Temu常见的缩略图容器
        '[class*="thumbnails"]',
        '[class*="thumb-list"]',
        '[class*="image-list"]'
    ];
    
    let foundMainImages = false;
    
    // 首先尝试找到主图容器
    for (const selector of temuGallerySelectors) {
        const container = document.querySelector(selector);
        
        if (container) {
            const images = container.querySelectorAll('img');
            if (images.length > 0) {
                images.forEach(img => {
                    // 尝试所有可能的图片URL属性
                    let src = img.src || 
                             img.dataset.src || 
                             img.getAttribute('data-src') ||
                             img.getAttribute('data-lazy-src') || 
                             img.getAttribute('data-original') ||
                             img.getAttribute('data-image') ||
                             img.getAttribute('lazy-src');
                    
                    if (src && isValidMainImage(src)) {
                        src = cleanImageUrl(src);
                        imageSet.add(src);
                    }
                });
                
                if (imageSet.size > 0) {
                    foundMainImages = true;
                    break;
                }
            }
        }
    }
    
    // 策略2: 查找页面所有商品图片（更全面的方法）
    if (!foundMainImages) {
        // 查找所有可能的商品图片元素
        const allImages = document.querySelectorAll('img');
        
        const candidateImages = [];
        
        allImages.forEach(img => {
            // 尝试所有可能的图片URL属性
            let src = img.src || 
                     img.dataset.src || 
                     img.getAttribute('data-src') ||
                     img.getAttribute('data-lazy-src') || 
                     img.getAttribute('data-original') ||
                     img.getAttribute('data-image') ||
                     img.getAttribute('lazy-src') ||
                     img.srcset?.split(' ')[0]; // 尝试srcset
            
            if (src && isValidMainImage(src)) {
                const rect = img.getBoundingClientRect();
                const computedStyle = window.getComputedStyle(img);
                
                // 获取图片的实际显示尺寸
                const displayWidth = rect.width;
                const displayHeight = rect.height;
                
                // 主图和缩略图特征（放宽条件）：
                // 1. 显示尺寸适中（> 30px，包含更小的缩略图）
                // 2. 在页面范围内（扩大到整个页面高度的两倍）
                // 3. 不是完全隐藏的
                const isValidSize = displayWidth > 30 && displayHeight > 30;
                const isVisible = computedStyle.display !== 'none' && 
                                computedStyle.visibility !== 'hidden' && 
                                parseFloat(computedStyle.opacity || '1') > 0.05;
                
                // 扩大检测范围 - 包括滚动外的图片
                const isInPage = rect.top > -500 && rect.top < window.innerHeight + 2000;
                
                // 检查是否在主图区域（放宽到70%宽度）
                const isInMainArea = rect.left >= 0 && rect.left < window.innerWidth * 0.7;
                
                if (isValidSize && isVisible && isInPage && isInMainArea) {
                    candidateImages.push({
                        src: cleanImageUrl(src),
                        top: rect.top,
                        left: rect.left,
                        size: displayWidth * displayHeight,
                        element: img
                    });
                }
            }
        });
        
        // 按照位置排序（从上到下，从左到右）
        candidateImages.sort((a, b) => {
            // 先按top位置排序（上面的优先）
            const topDiff = a.top - b.top;
            if (Math.abs(topDiff) > 30) return topDiff;
            // top位置相近时，按left位置排序（左边的优先）
            const leftDiff = a.left - b.left;
            if (Math.abs(leftDiff) > 20) return leftDiff;
            // 位置都相近时，按尺寸排序（大的优先）
            return b.size - a.size;
        });
        
        // 去重并限制数量
        const seenUrls = new Set();
        for (const candidate of candidateImages) {
            if (seenUrls.size >= 25) break; // 进一步增加限制
            const cleanSrc = candidate.src;
            if (!seenUrls.has(cleanSrc)) {
                seenUrls.add(cleanSrc);
                imageSet.add(cleanSrc);
            }
        }
    }
    
    // 转换为数组（保留最多25张，确保不漏图）
    info.images = Array.from(imageSet).slice(0, 25);

    // 辅助函数：清理图片URL
    function cleanImageUrl(url) {
        if (!url) return '';
        
        // 处理相对URL
        if (url.startsWith('//')) {
            url = 'https:' + url;
        } else if (url.startsWith('/')) {
            url = window.location.origin + url;
        }
        
        try {
            // 移除尺寸和质量参数，获取高质量原图
            url = url.replace(/\/\d+x\d+/g, '');
            url = url.replace(/\/w_\d+/g, '');
            url = url.replace(/\/h_\d+/g, '');
            url = url.replace(/\/q_\d+/g, '');
            url = url.replace(/\/format\/[^\/]+/g, '');
            url = url.replace(/_\d+x\d+\./g, '.');
            
            // 如果是kwcdn.com的图片，尝试获取原图
            if (url.includes('kwcdn.com')) {
                // 移除查询参数，但保留必要的路径
                const urlObj = new URL(url);
                urlObj.search = '';
                url = urlObj.toString();
            }
        } catch (e) {
            // 如果URL解析失败，返回原始URL
            console.warn('URL cleaning failed:', e);
        }
        
        return url;
    }
    
    // 辅助函数：验证是否是有效的主图
    function isValidMainImage(url) {
        if (!url || url.length < 15) return false;
        
        const urlLower = url.toLowerCase();
        
        // 必须是kwcdn.com的图片（Temu的CDN）
        if (!urlLower.includes('kwcdn.com')) return false;
        
        // 必须包含商品相关路径（放宽条件）
        const hasProductPath = urlLower.includes('/product/') || 
                              urlLower.includes('/goods/') ||
                              urlLower.includes('/fancy/') || // Temu有时用fancy路径
                              urlLower.includes('/open/') ||  // 或open路径
                              urlLower.includes('product') ||
                              urlLower.includes('goods');
        
        if (!hasProductPath) return false;
        
        // 只排除明确的非商品图片
        const excludePatterns = [
            'icon.png', 'icon.jpg', 
            'logo.png', 'logo.jpg',
            'avatar.', 'badge.', 
            'ad-image', 'advertisement',
            'favicon', 'sprite.png',
            // 排除视频
            'video', '.mp4', '.mov',
            // 只排除极小的图标
            '/16x16/', '/20x20/', '/24x24/', '/32x32/'
        ];
        
        for (const pattern of excludePatterns) {
            if (urlLower.includes(pattern)) {
                return false;
            }
        }
        
        // 必须是有效的图片格式
        const validExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
        const hasValidExtension = validExtensions.some(ext => urlLower.includes(ext));
        
        // 如果没有明确的扩展名，但URL看起来像图片，也接受
        const looksLikeImage = !hasValidExtension && 
                              (urlLower.includes('/product/') || 
                               urlLower.includes('/goods/') ||
                               urlLower.includes('/fancy/'));
        
        return hasValidExtension || looksLikeImage;
    }

    return info;
}

// 监听来自popup的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'getProductInfo') {
        const info = extractProductInfo();
        sendResponse(info);
    }
    return true; // 保持消息通道开放
});

