/**
 * content.js - Temu & Amazon Product Scraper
 * 
 * @author 黄碧冠
 * @email 1057234389@qq.com
 * @copyright 版权所有，未经授权不得用于商业用途
 * 
 * 如需商业使用或授权，请联系作者：1057234389@qq.com
 */

// Website detection
function getCurrentSite() {
    const hostname = window.location.hostname;
    if (hostname.includes('temu.com')) {
        return 'temu';
    } else if (hostname.includes('amazon.')) {
        return 'amazon';
    }
    return 'unknown';
}

// Configuration
const CONFIG = {
    maxImages: 30,
    minImageSize: 80, // px - 降低最小尺寸，以便抓取缩略图（会通过其他机制提取大图URL）
    ignoredPatterns: [
        'icon', 'logo', 'avatar', 'badge', 'ad-image', 
        'favicon', 'sprite', 'video', '.mp4', '.mov', 
        '/16x16/', '/20x20/', '/32x32/', '/48x48/', '/64x64/',
        'recommend', 'related', 'similar', // 过滤推荐商品
        'seller', 'shop', 'store', 'merchant' // 过滤商家/店铺相关
    ],
    // 更精确的主图区域选择器（优先级从高到低）
    gallerySelectors: [
        // Temu 主图区域的语义化属性（最可靠，不会被混淆）
        '[role="listbox"]',  // 主图轮播列表容器
        '[role="list"]',     // 备用：列表容器
        '[role="tablist"]',  // 备用：标签页列表
        // 尝试各种可能的类名（可能被混淆，但仍值得尝试）
        '[class*="GoodsImage"]',
        '[class*="ProductImage"]', 
        '[class*="goodsImage"]',
        '[class*="productImage"]',
        '[class*="MainImage"]',
        '[class*="mainImage"]',
        '[class*="goods-image"]',
        '[class*="product-image"]',
        '[data-testid*="product-image"]',
        '[data-testid*="main-image"]',
        '[data-testid*="gallery"]',
        // 主图轮播容器
        '.goods-gallery',
        '.product-gallery',
        '[class*="gallery"]',
        '[class*="Gallery"]',
        // 缩略图列表
        '[class*="thumb"]',
        '[class*="thumbnail"]',
        // 左侧内容区域（通用）
        '[class*="left"]',
        '[class*="Left"]'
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
    console.log('[TemuTools] Received message:', request);
    if (request.action === 'getProductInfo') {
        console.log('[TemuTools] Extracting product info...');
        try {
            const info = extractProductInfo();
            console.log('[TemuTools] Product info extracted:', {
                title: info.title,
                url: info.url,
                imageCount: info.images ? info.images.length : 0
            });
            sendResponse(info);
        } catch (error) {
            console.error('[TemuTools] Error extracting product info:', error);
            sendResponse({
                error: error.message,
                title: '',
                url: window.location.href,
                images: [],
                imagesWithMeta: []
            });
        }
    }
    return true; // 保持消息通道开放以支持异步响应
});

// 初始化日志 - 确保在页面加载时输出
(function() {
    console.log('[TemuTools] ========================================');
    console.log('[TemuTools] content.js loaded');
    console.log('[TemuTools] URL:', window.location.href);
    console.log('[TemuTools] Hostname:', window.location.hostname);
    console.log('[TemuTools] Current site:', getCurrentSite());
    console.log('[TemuTools] Chrome Extension API available:', typeof chrome !== 'undefined' && !!chrome.runtime);
    console.log('[TemuTools] ========================================');
})();

function extractProductInfo() {
    console.log('[TemuTools] extractProductInfo called');
    const site = getCurrentSite();
    console.log('[TemuTools] Current site:', site);
    
    const title = getTitle();
    console.log('[TemuTools] Title extracted:', title);
    
    const imagesData = getImages();
    console.log('[TemuTools] Images extracted:', imagesData.length);
    
    const result = {
        title: title,
        url: getCleanUrl(),
        images: imagesData.map(item => item.url),
        imagesWithMeta: imagesData  // 包含重复标记的完整数据
    };
    
    console.log('[TemuTools] Product info result:', {
        title: result.title,
        url: result.url,
        imageCount: result.images.length
    });
    
    return result;
}

function getCleanUrl() {
    return window.location.href.split('?')[0];
}

function getTitle() {
    const site = getCurrentSite();
    
    if (site === 'amazon') {
        // Amazon 商品标题选择器
        const amazonSelectors = [
            '#productTitle',
            'h1.a-size-large.product-title-word-break',
            'h1[data-automation-id="title"]',
            'h1.a-size-base-plus',
            'span#productTitle',
            'h1'
        ];
        
        for (const sel of amazonSelectors) {
            const el = document.querySelector(sel);
            if (el && el.textContent.trim()) {
                return el.textContent.trim();
            }
        }
    } else if (site === 'temu') {
        // Temu 商品标题选择器
        const temuSelectors = [
            'h1[data-testid="product-title"]',
            'h1.product-title',
            '[data-testid="product-name"]',
            '.product-name',
            'h1'
        ];
        
        for (const sel of temuSelectors) {
            const el = document.querySelector(sel);
            if (el && el.textContent.trim()) {
                return el.textContent.trim();
            }
        }
    }
    
    return document.title || 'Unknown Product';
}

function getImages() {
    const site = getCurrentSite();
    
    if (site === 'amazon') {
        return getAmazonImages();
    } else if (site === 'temu') {
        return getTemuImages();
    }
    
    return [];
}

function getTemuImages() {
    const imageArray = [];  // 保持顺序的数组
    const seenUrls = new Set();  // 用于检测重复
    const processedContainers = new Set();  // 防止重复处理容器
    
    console.log('[TemuTools] Starting Temu image extraction...');
    
    // 1. 优先尝试从 [role="listbox"] 提取（Temu主图缩略图列表）
    const listboxContainer = document.querySelector('[role="listbox"]');
    if (listboxContainer) {
        console.log('[TemuTools] Found [role="listbox"] container');
        const options = listboxContainer.querySelectorAll('[role="option"]');
        console.log(`[TemuTools] Found ${options.length} option elements`);
        
        options.forEach((option, idx) => {
            // 从每个 option 中提取图片URL（从 background-image 或 img src）
            let url = null;
            
            // 优先从 background-image 提取
            const bgElement = option.querySelector('[style*="background-image"]');
            if (bgElement) {
                const style = bgElement.getAttribute('style');
                const match = style.match(/url\(['"](https:\/\/[^'"]+)['"]\)/);
                if (match && match[1]) {
                    url = match[1];
                }
            }
            
            // 如果没有找到，从 img 标签提取
            if (!url) {
                const img = option.querySelector('img');
                if (img) {
                    url = getHighestResUrl(img);
                }
            }
            
            if (url) {
                // 清洗URL（移除查询参数）
                try {
                    if (url.includes('kwcdn.com')) {
                        const urlObj = new URL(url);
                        urlObj.search = '';
                        url = urlObj.toString();
                    }
                } catch (e) {
                    // 忽略URL解析错误
                }
                
                const isDuplicate = seenUrls.has(url);
                console.log(`[TemuTools] Option ${idx}: ${url.substring(0, 60)}... (dup: ${isDuplicate})`);
                
                imageArray.push({
                    url: url,
                    isDuplicate: isDuplicate
                });
                seenUrls.add(url);
            }
        });
        
        if (imageArray.length >= 3) {
            console.log(`[TemuTools] Successfully extracted ${imageArray.length} images from [role="listbox"]`);
            return imageArray.slice(0, CONFIG.maxImages);
        }
    }
    
    // 2. 如果 listbox 方法失败，尝试其他选择器
    console.log('[TemuTools] Fallback to gallery selectors');
    for (const selector of CONFIG.gallerySelectors) {
        const containers = document.querySelectorAll(selector);
        console.log(`[TemuTools] Selector "${selector}" matched ${containers.length} containers`);
        
        for (const container of containers) {
            if (processedContainers.has(container)) {
                console.log(`[TemuTools] Container already processed, skipping`);
                continue;
            }
            processedContainers.add(container);
            
            if (isExcludedContainer(container)) {
                console.log(`[TemuTools] Container excluded (recommend/related area)`);
                continue;
            }
            
            const images = container.querySelectorAll('img');
            console.log(`[TemuTools] Container has ${images.length} images`);
            
            if (images.length > 0) {
                const beforeCount = imageArray.length;
                extractFromElements(images, imageArray, seenUrls, false, container);
                const addedCount = imageArray.length - beforeCount;
                console.log(`[TemuTools] Added ${addedCount} valid images (total: ${imageArray.length})`);
                
                if (imageArray.length > beforeCount && imageArray.length >= 3) {
                    console.log(`[TemuTools] Found enough images (${imageArray.length}) with selector: ${selector}`);
                    return imageArray.slice(0, CONFIG.maxImages);
                }
            }
        }
        
        if (imageArray.length >= 3) {
            console.log(`[TemuTools] Stopping at selector: ${selector}, found ${imageArray.length} images`);
            break;
        }
    }

    // 3. Fallback: 如果主图区域没找到足够图片，扫描整个文档
    if (imageArray.length < 3) {
        console.log('[TemuTools] Fallback to full document scan');
        const allImages = document.querySelectorAll('img');
        extractFromElements(allImages, imageArray, seenUrls, true, null); // strictMode = true
    }

    console.log(`[TemuTools] Total Temu images found: ${imageArray.length}`);
    return imageArray.slice(0, CONFIG.maxImages);
}

function getAmazonImages() {
    const imageArray = [];
    const seenUrls = new Set();
    
    console.log('[TemuTools] Starting Amazon image extraction (carousel only)...');
    
    // Amazon 商品主图轮播图通常在这些位置：
    // 1. 缩略图列表 - #altImages ul li (最可靠，只包含轮播图)
    // 2. 主图容器中的缩略图 - #imageBlock_feature_div ul li
    // 3. 主图显示区域 - #landingImage (当前显示的主图)
    
    // 方法1: 从缩略图列表提取（最可靠，只包含轮播图）
    const thumbnailList = document.querySelector('#altImages ul, #imageBlock_feature_div ul, .a-unordered-list.a-vertical');
    if (thumbnailList) {
        console.log('[TemuTools] Found Amazon thumbnail list');
        
        // 只从列表项中提取图片，排除按钮、图标等
        const listItems = thumbnailList.querySelectorAll('li');
        console.log(`[TemuTools] Found ${listItems.length} list items`);
        
        listItems.forEach((li, idx) => {
            // 排除包含按钮、图标等的列表项
            const hasButton = li.querySelector('button, [role="button"]');
            const hasIcon = li.querySelector('[class*="icon"], [class*="Icon"], svg');
            
            if (hasButton || hasIcon) {
                console.log(`[TemuTools] Skipping list item ${idx} (contains button/icon)`);
                return;
            }
            
            // 查找图片
            const img = li.querySelector('img');
            if (img) {
                const rect = img.getBoundingClientRect();
                // 只选择足够大的图片（排除小图标）
                if (rect.width >= 50 && rect.height >= 50) {
                    let url = getAmazonImageUrl(img);
                    if (url && isValidAmazonUrl(url) && !seenUrls.has(url)) {
                        imageArray.push({
                            url: url,
                            isDuplicate: false
                        });
                        seenUrls.add(url);
                        console.log(`[TemuTools] Amazon carousel image ${imageArray.length}: ${url.substring(0, 60)}...`);
                    }
                }
            }
        });
    }
    
    // 方法2: 如果缩略图列表没找到，尝试从主图容器提取
    if (imageArray.length === 0) {
        console.log('[TemuTools] Fallback: trying main image container');
        const mainImageContainer = document.querySelector('#main-image-container, #imageBlock_feature_div, #imageBlock');
        if (mainImageContainer) {
            console.log('[TemuTools] Found Amazon main image container');
            
            // 优先从缩略图区域提取
            const thumbnails = mainImageContainer.querySelectorAll('ul li img, .a-unordered-list li img');
            if (thumbnails.length > 0) {
                thumbnails.forEach((img, idx) => {
                    // 排除图标和按钮中的图片
                    const parent = img.closest('li, button, [role="button"]');
                    if (parent && (parent.querySelector('button, [role="button"]') || parent.querySelector('svg'))) {
                        return;
                    }
                    
                    const rect = img.getBoundingClientRect();
                    if (rect.width >= 50 && rect.height >= 50) {
                        let url = getAmazonImageUrl(img);
                        if (url && isValidAmazonUrl(url) && !seenUrls.has(url)) {
                            imageArray.push({
                                url: url,
                                isDuplicate: false
                            });
                            seenUrls.add(url);
                            console.log(`[TemuTools] Amazon carousel image ${imageArray.length}: ${url.substring(0, 60)}...`);
                        }
                    }
                });
            } else {
                // 如果没有缩略图列表，尝试从主图元素提取
                const mainImage = mainImageContainer.querySelector('#landingImage, #imgBlkFront, img[data-a-dynamic-image]');
                if (mainImage) {
                    let url = getAmazonImageUrl(mainImage);
                    if (url && isValidAmazonUrl(url)) {
                        imageArray.push({
                            url: url,
                            isDuplicate: false
                        });
                        console.log('[TemuTools] Found Amazon main image');
                    }
                }
            }
        }
    }
    
    // 方法3: 最后备用 - 从主图元素提取
    if (imageArray.length === 0) {
        console.log('[TemuTools] Fallback: trying main image element');
        const mainImage = document.querySelector('#landingImage, #imgBlkFront');
        if (mainImage) {
            let url = getAmazonImageUrl(mainImage);
            if (url && isValidAmazonUrl(url)) {
                imageArray.push({
                    url: url,
                    isDuplicate: false
                });
                console.log('[TemuTools] Found Amazon main image');
            }
        }
    }
    
    console.log(`[TemuTools] Total Amazon carousel images found: ${imageArray.length}`);
    return imageArray.slice(0, CONFIG.maxImages);
}

function getAmazonImageUrl(img) {
    let url = null;
    
    // 1. 优先处理 data-a-dynamic-image (Amazon 的 JSON 格式图片数据)
    const dynamicImage = img.getAttribute('data-a-dynamic-image');
    if (dynamicImage) {
        try {
            const data = JSON.parse(dynamicImage);
            if (typeof data === 'object' && !Array.isArray(data)) {
                // data-a-dynamic-image 格式: { "url1": [width, height], "url2": [width, height] }
                // 选择最大尺寸的图片
                let maxSize = 0;
                let bestUrl = null;
                for (const [imgUrl, dimensions] of Object.entries(data)) {
                    if (Array.isArray(dimensions) && dimensions.length >= 2) {
                        const size = dimensions[0] * dimensions[1];
                        if (size > maxSize) {
                            maxSize = size;
                            bestUrl = imgUrl;
                        }
                    }
                }
                if (bestUrl) {
                    url = bestUrl;
                    console.log(`[TemuTools] Extracted from data-a-dynamic-image: ${url.substring(0, 60)}...`);
                }
            }
        } catch (e) {
            console.log('[TemuTools] Failed to parse data-a-dynamic-image:', e);
        }
    }
    
    // 2. 如果没有从 data-a-dynamic-image 获取，尝试其他属性
    if (!url) {
        url = img.getAttribute('data-old-src') ||
              img.getAttribute('data-src') ||
              img.getAttribute('data-lazy-src') ||
              img.src;
    }
    
    if (!url) return null;
    
    // 处理相对 URL
    if (url.startsWith('//')) url = 'https:' + url;
    if (url.startsWith('/')) url = window.location.origin + url;
    
    // 清理 Amazon 图片 URL，获取高质量版本
    try {
        if (url.includes('media-amazon.com') || url.includes('images-na.ssl-images-amazon.com') || url.includes('images.amazon.com')) {
            // Amazon 图片 URL 格式: .../images/I/.../._AC_SL1500_.jpg
            // 尝试替换为更高分辨率（1500 是常见的高分辨率）
            url = url.replace(/_AC_SL\d+_/, '_AC_SL1500_');
            url = url.replace(/_AC_UL\d+_/, '_AC_UL1500_');
            url = url.replace(/_AC_SX\d+_/, '_AC_SX1500_');
            url = url.replace(/_AC_SY\d+_/, '_AC_SY1500_');
        }
    } catch (e) {
        // 忽略 URL 解析错误
    }
    
    return url;
}

function isValidAmazonUrl(url) {
    if (!url || url.length < 10) return false;
    const lower = url.toLowerCase();
    
    // 必须是 Amazon 图片域名
    if (!lower.includes('media-amazon.com') && 
        !lower.includes('images-na.ssl-images-amazon.com') &&
        !lower.includes('images.amazon.com')) {
        return false;
    }
    
    // 检查忽略模式
    if (CONFIG.ignoredPatterns.some(p => lower.includes(p))) return false;
    
    return true;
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

    console.log(`[TemuTools] Extracting from ${elements.length} img elements, strictMode: ${strictMode}`);

    elements.forEach((img, idx) => {
        // 排除不在推荐区域的图片
        if (isExcludedContainer(img)) {
            console.log(`[TemuTools] Image ${idx} excluded (in recommend area)`);
            return;
        }
        
        const src = getHighestResUrl(img);
        if (!src) {
            console.log(`[TemuTools] Image ${idx} no valid src`);
            return;
        }

        // 严格模式或基本验证
        if (strictMode) {
            if (!isValidImageElement(img)) {
                const rect = img.getBoundingClientRect();
                console.log(`[TemuTools] Image ${idx} failed validation (size: ${rect.width}x${rect.height}, left: ${rect.left})`);
                return;
            }
        } else {
            // 非严格模式也要做基本尺寸检查
            const rect = img.getBoundingClientRect();
            if (rect.width < CONFIG.minImageSize || rect.height < CONFIG.minImageSize) {
                console.log(`[TemuTools] Image ${idx} too small (${rect.width}x${rect.height})`);
                return;
            }
        }

        if (isValidUrl(src)) {
            const rect = img.getBoundingClientRect();
            const isDup = seenUrls.has(src);
            console.log(`[TemuTools] Image ${idx} valid: ${src.substring(0, 60)}... (${rect.width}x${rect.height}, left: ${rect.left}, dup: ${isDup})`);
            candidates.push({
                src: src,
                top: rect.top,
                left: rect.left,
                size: rect.width * rect.height,
                element: img
            });
        } else {
            console.log(`[TemuTools] Image ${idx} invalid URL pattern`);
        }
    });

    // 排序：优先选择左上角的大图
    candidates.sort((a, b) => {
        // 严格模式下，优先左侧 + 顶部的图片（主图通常在左上角）
        if (strictMode) {
            // 计算综合得分：左侧位置权重更高
            const scoreA = (a.left < 600 ? 0 : 5000) + a.top;
            const scoreB = (b.left < 600 ? 0 : 5000) + b.top;
            return scoreA - scoreB;
        }
        
        // 非严格模式：主图区域，按左侧位置排序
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
    let src = null;
    
    // 1. 优先从父元素的 background-image 中提取大图URL
    let parent = img.closest('[role="option"]') || img.parentElement;
    if (parent) {
        // 查找包含 background-image 的子元素
        const bgElement = parent.querySelector('[style*="background-image"]');
        if (bgElement) {
            const style = bgElement.getAttribute('style');
            if (style) {
                // 提取 url() 中的 URL
                const match = style.match(/url\(['"](https:\/\/[^'"]+)['"]\)/);
                if (match && match[1]) {
                    src = match[1];
                    console.log(`[TemuTools] Found image URL in background-image`);
                }
            }
        }
        
        // 2. 尝试从父元素的 data 属性中查找
        if (!src) {
            for (let attr of parent.attributes) {
                if (attr.name.startsWith('data-') && attr.value && attr.value.includes('kwcdn.com')) {
                    try {
                        if (attr.value.startsWith('{') || attr.value.startsWith('[')) {
                            const data = JSON.parse(attr.value);
                            if (data.url) src = data.url;
                            else if (data.image) src = data.image;
                            else if (Array.isArray(data) && data[0]) src = data[0];
                        } else if (attr.value.startsWith('http')) {
                            src = attr.value;
                        }
                        if (src) {
                            console.log(`[TemuTools] Found image URL in parent data attribute: ${attr.name}`);
                            break;
                        }
                    } catch (e) {
                        // 继续尝试其他属性
                    }
                }
            }
        }
    }
    
    // 3. 从 img 标签本身的属性获取
    if (!src) {
        src = img.getAttribute('data-src') || 
              img.getAttribute('data-lazy-src') || 
              img.getAttribute('data-original') || 
              img.getAttribute('data-image') || 
              img.src;
    }

    if (!src) return null;

    // Handle relative URLs
    if (src.startsWith('//')) src = 'https:' + src;
    if (src.startsWith('/')) src = window.location.origin + src;

    // Clean Temu/CDN specific parameters to get original quality
    try {
        // Remove size constraints and query parameters for highest quality
        // 移除 imageView2/2/w/150/q/50/format/avif 这样的参数
        if (src.includes('kwcdn.com')) {
            const urlObj = new URL(src);
            // 移除所有查询参数，获取原图
            urlObj.search = '';
            src = urlObj.toString();
        }
        
        // Remove size constraints like /400x400/ or /w_800/
        src = src.replace(/\/\d+x\d+\//, '/')
                 .replace(/\/w_\d+/, '')
                 .replace(/\/h_\d+/, '')
                 .replace(/\/q_\d+/, '')
                 .replace(/\/format\/[\w]+/, '');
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
    
    // 在严格模式下，优先左侧图片（主图通常在左侧 < 700px）
    // 右侧通常是商品详情、推荐等
    if (rect.left > 800) {
        return false;  // 排除右侧图片
    }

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
    const site = getCurrentSite();
    
    if (site === 'amazon') {
        return isValidAmazonUrl(url);
    } else if (site === 'temu') {
        // Must be kwcdn for Temu (usually)
        if (!lower.includes('kwcdn.com') && !lower.includes('temu.com')) return false;
        // Check ignored patterns
        if (CONFIG.ignoredPatterns.some(p => lower.includes(p))) return false;
        return true;
    }
    
    return false;
}
