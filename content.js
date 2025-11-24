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
    
    // 策略1: 查找主图轮播区域（最常见的结构）
    const mainGallerySelectors = [
        '[class*="main-gallery"] img',
        '[class*="product-gallery"] img',
        '[class*="image-gallery"] img',
        '[class*="swiper"] img',
        '[class*="carousel"] img',
        '[data-testid*="gallery"] img',
        '[data-testid*="image"] img'
    ];
    
    let foundMainImages = false;
    
    for (const selector of mainGallerySelectors) {
        const container = document.querySelector(selector.split(' img')[0]);
        if (container) {
            const images = container.querySelectorAll('img');
            if (images.length > 0) {
                images.forEach(img => {
                    let src = img.src || img.dataset.src || img.getAttribute('data-lazy-src') || 
                             img.getAttribute('data-original') || img.getAttribute('data-src');
                    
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
    
    // 策略2: 如果没找到，查找所有可能的商品图片，但进行更严格的过滤
    if (!foundMainImages) {
        // 查找所有包含kwcdn.com的图片
        const allImages = document.querySelectorAll('img[src*="kwcdn.com"], img[data-src*="kwcdn.com"]');
        
        // 分析图片尺寸和位置，优先选择大尺寸的主图
        const candidateImages = [];
        
        allImages.forEach(img => {
            let src = img.src || img.dataset.src || img.getAttribute('data-lazy-src') || 
                     img.getAttribute('data-original') || img.getAttribute('data-src');
            
            if (src && isValidMainImage(src)) {
                // 检查图片尺寸（主图通常较大）
                const width = img.naturalWidth || img.width || 0;
                const height = img.naturalHeight || img.height || 0;
                
                // 主图通常宽度或高度大于300px
                if (width > 300 || height > 300 || width === 0 || height === 0) {
                    // 检查是否在商品详情区域（排除页头、页脚等）
                    const rect = img.getBoundingClientRect();
                    const isInProductArea = rect.top > 100 && rect.top < window.innerHeight - 200;
                    
                    if (isInProductArea) {
                        candidateImages.push({
                            src: cleanImageUrl(src),
                            area: width * height,
                            element: img
                        });
                    }
                }
            }
        });
        
        // 按面积排序，取前10-15张（去重后）
        candidateImages.sort((a, b) => b.area - a.area);
        
        // 去重并限制数量（最多15张，通常主图在10张左右）
        const seenUrls = new Set();
        for (const candidate of candidateImages) {
            if (seenUrls.size >= 15) break;
            if (!seenUrls.has(candidate.src)) {
                seenUrls.add(candidate.src);
                imageSet.add(candidate.src);
            }
        }
    }
    
    // 转换为数组并进一步过滤
    info.images = Array.from(imageSet).filter(img => {
        return isValidMainImage(img);
    }).slice(0, 15); // 最多保留15张，通常主图在10张左右

    // 辅助函数：清理图片URL
    function cleanImageUrl(url) {
        if (!url) return '';
        
        // 移除尺寸和质量参数，获取高质量原图
        url = url.replace(/\/\d+x\d+/, '');
        url = url.replace(/\/w_\d+/, '');
        url = url.replace(/\/h_\d+/, '');
        url = url.replace(/\/q_\d+/, '');
        url = url.replace(/\/format\/[^\/]+/, '');
        
        // 如果是kwcdn.com的图片，尝试获取原图
        if (url.includes('kwcdn.com')) {
            // 移除查询参数，但保留必要的路径
            const urlObj = new URL(url);
            urlObj.search = '';
            url = urlObj.toString();
        }
        
        return url;
    }
    
    // 辅助函数：验证是否是有效的主图
    function isValidMainImage(url) {
        if (!url || url.length < 20) return false;
        
        // 排除图标、logo、小图等
        const excludePatterns = [
            'icon', 'logo', 'avatar', 'badge', 'banner',
            'ad', 'advertisement', 'promo',
            'thumb', 'thumbnail', 'small',
            'favicon', 'sprite'
        ];
        
        const urlLower = url.toLowerCase();
        for (const pattern of excludePatterns) {
            if (urlLower.includes(pattern)) {
                return false;
            }
        }
        
        // 必须是有效的图片格式
        const validExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
        const hasValidExtension = validExtensions.some(ext => urlLower.includes(ext));
        
        // 必须是kwcdn.com的图片或包含product关键词
        const isProductImage = urlLower.includes('kwcdn.com') || 
                              urlLower.includes('product') ||
                              urlLower.includes('goods');
        
        return hasValidExtension && isProductImage;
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

