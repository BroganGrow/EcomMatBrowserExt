// content.js - Temu Product Scraper

// Configuration
const CONFIG = {
    maxImages: 30,
    minImageSize: 100, // px - 提高最小尺寸，过滤小图标
    ignoredPatterns: [
        'icon', 'logo', 'avatar', 'badge', 'ad-image', 
        'favicon', 'sprite', 'video', '.mp4', '.mov', 
        '/16x16/', '/20x20/', '/32x32/', '/48x48/', '/64x64/',
        'recommend', 'related', 'similar', // 过滤推荐商品
        'seller', 'shop', 'store', 'merchant' // 过滤商家/店铺相关
    ],
    // 更精确的主图区域选择器（优先级从高到低）
    gallerySelectors: [
        // Temu 主图区域的特征选择器
        '[class*="GoodsImage"]',
        '[class*="ProductImage"]', 
        '[class*="goodsImage"]',
        '[class*="productImage"]',
        '[class*="MainImage"]',
        '[class*="mainImage"]',
        '[data-testid*="product-image"]',
        '[data-testid*="main-image"]',
        // 主图轮播容器（仅限左侧主图区域）
        '.goods-gallery',
        '.product-gallery',
        // 缩略图列表
        '[class*="thumb"]',
        '[class*="thumbnail"]'
    ],
    // 需要排除的区域（推荐商品、相关商品、店铺信息等）
    excludeSelectors: [
        '[class*="recommend"]',
        '[class*="related"]',
        '[class*="similar"]',
        '[class*="you-may-like"]',
        '[class*="also-bought"]',
        '[class*="hot-sale"]',
        '[class*="seller"]',
        '[class*="shop"]',
        '[class*="store"]',
        '[class*="merchant"]',
        '[class*="vendor"]',
        '[class*="review"]',  // 评论区
        '[class*="comment"]'  // 评论区
    ]
};

// Main Message Listener
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'getProductInfo') {
        const info = extractProductInfo();
        sendResponse(info);
    }
    return true;
});

function extractProductInfo() {
    const imagesData = getImages();
    return {
        title: getTitle(),
        url: getCleanUrl(),
        images: imagesData.map(item => item.url),
        imagesWithMeta: imagesData  // 包含重复标记的完整数据
    };
}

function getCleanUrl() {
    return window.location.href.split('?')[0];
}

function getTitle() {
    // Priority list of selectors
    const selectors = [
        'h1[data-testid="product-title"]',
        'h1.product-title',
        '[data-testid="product-name"]',
        '.product-name',
        'h1'
    ];

    for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (el && el.textContent.trim()) {
            return el.textContent.trim();
        }
    }
    return document.title || 'Unknown Product';
}

function getImages() {
    const imageArray = [];  // 保持顺序的数组
    const seenUrls = new Set();  // 用于检测重复
    
    // 1. 尝试找到主图区域容器（优先级最高）
    let containerFound = false;
    for (const selector of CONFIG.gallerySelectors) {
        const containers = document.querySelectorAll(selector);
        
        for (const container of containers) {
            // 排除推荐商品等区域
            if (isExcludedContainer(container)) continue;
            
            const images = container.querySelectorAll('img');
            if (images.length > 0) {
                extractFromElements(images, imageArray, seenUrls, false, container);
                containerFound = true;
                
                // 如果找到足够的主图，停止搜索
                if (imageArray.length >= 5) {
                    return imageArray.slice(0, CONFIG.maxImages);
                }
            }
        }
    }

    // 2. Fallback: 如果主图区域没找到足够图片，扫描整个文档
    if (imageArray.length < 3) {
        const allImages = document.querySelectorAll('img');
        extractFromElements(allImages, imageArray, seenUrls, true, null); // strictMode = true
    }

    return imageArray.slice(0, CONFIG.maxImages);
}

// 检查容器是否属于排除区域
function isExcludedContainer(container) {
    for (const selector of CONFIG.excludeSelectors) {
        if (container.closest(selector)) {
            return true;
        }
    }
    return false;
}

function extractFromElements(elements, array, seenUrls, strictMode = false, container = null) {
    const candidates = [];

    elements.forEach(img => {
        // 排除不在推荐区域的图片
        if (isExcludedContainer(img)) return;
        
        const src = getHighestResUrl(img);
        if (!src) return;

        // 严格模式或基本验证
        if (strictMode) {
            if (!isValidImageElement(img)) return;
        } else {
            // 非严格模式也要做基本尺寸检查
            const rect = img.getBoundingClientRect();
            if (rect.width < CONFIG.minImageSize || rect.height < CONFIG.minImageSize) return;
        }

        if (isValidUrl(src)) {
            const rect = img.getBoundingClientRect();
            candidates.push({
                src: src,
                top: rect.top,
                left: rect.left,
                size: rect.width * rect.height,
                element: img
            });
        }
    });

    // 排序：优先选择左上角的大图
    candidates.sort((a, b) => {
        // 严格模式：按位置排序（顶部优先）
        if (strictMode) {
            const topScoreA = a.top > 0 ? a.top : 10000;
            const topScoreB = b.top > 0 ? b.top : 10000;
            return topScoreA - topScoreB;
        }
        
        // 非严格模式：主图区域，按左侧位置排序（主图在左，缩略图也在左）
        // 优先左上角的图片
        const scoreA = (a.left < 500 ? 0 : 1000) + a.top;
        const scoreB = (b.left < 500 ? 0 : 1000) + b.top;
        return scoreA - scoreB;
    });

    // 添加到数组，标记是否重复
    candidates.forEach(c => {
        const isDuplicate = seenUrls.has(c.src);
        array.push({
            url: c.src,
            isDuplicate: isDuplicate
        });
        seenUrls.add(c.src);
    });
}

function getHighestResUrl(img) {
    // Check various attributes for the real URL
    let src = img.getAttribute('data-src') || 
              img.getAttribute('data-lazy-src') || 
              img.getAttribute('data-original') || 
              img.getAttribute('data-image') || 
              img.src;

    if (!src) return null;

    // Handle relative URLs
    if (src.startsWith('//')) src = 'https:' + src;
    if (src.startsWith('/')) src = window.location.origin + src;

    // Clean Temu/CDN specific parameters to get original quality
    try {
        // Remove size constraints like /400x400/ or /w_800/
        src = src.replace(/\/\d+x\d+\//, '/')
                 .replace(/\/w_\d+/, '')
                 .replace(/\/h_\d+/, '')
                 .replace(/\/q_\d+/, '')
                 .replace(/\/format\/[\w]+/, '');
        
        // Fix specific kwcdn patterns if needed
        if (src.includes('kwcdn.com')) {
            const urlObj = new URL(src);
            // Often the path itself is the resource, query params are for processing
            // But be careful, sometimes query params are essential.
            // For Temu usually removing query params is safe for the raw image.
            urlObj.search = '';
            src = urlObj.toString();
        }
    } catch (e) {
        // Ignore URL parsing errors
    }

    return src;
}

function isValidImageElement(img) {
    const rect = img.getBoundingClientRect();
    const style = window.getComputedStyle(img);

    // Must be visible
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;

    // Must be of decent size
    if (rect.width < CONFIG.minImageSize || rect.height < CONFIG.minImageSize) return false;

    // Must be generally in the viewable area or slightly below
    if (rect.top < -1000 || rect.top > window.innerHeight * 3) return false;

    // 排除圆形图片（通常是头像/logo）
    const borderRadius = style.borderRadius;
    if (borderRadius === '50%' || borderRadius === '100%') return false;
    
    // 如果图片接近正方形且较小，可能是头像
    const aspectRatio = rect.width / rect.height;
    if (Math.abs(aspectRatio - 1) < 0.1 && rect.width < 150) {
        // 接近正方形且小于150px，可能是头像/logo
        return false;
    }

    return true;
}

function isValidUrl(url) {
    if (!url || url.length < 10) return false;
    const lower = url.toLowerCase();
    
    // Must be kwcdn for Temu (usually)
    if (!lower.includes('kwcdn.com') && !lower.includes('temu.com')) return false;

    // Check ignored patterns
    if (CONFIG.ignoredPatterns.some(p => lower.includes(p))) return false;

    return true;
}
