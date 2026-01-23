/**
 * content.js - Temu & Amazon Product Scraper
 * 
 * @author 黄碧冠
 * @email 1057234389@qq.com
 * @copyright 版权所有，未经授权不得用于商业用途
 * 
 * 如需商业使用或授权，请联系作者：1057234389@qq.com
 */

// 防重复注入（Manifest + 手动注入时会多次执行）
(function () {
    // 已注入则跳过
    if (window.__TEMUTOOLS_INJECTED__) {
        console.log('[TemuTools] content.js already injected, skip duplicate');
        return;
    }
    // 标记已注入
    // @ts-ignore
    window.__TEMUTOOLS_INJECTED__ = true;

    // ====== 版本标记 v2.2 - 2025-12-27 ======
    console.log('[TemuTools] ★★★ content.js v2.2 loaded - 只保留高清图片 ★★★');

// Website detection
function getCurrentSite() {
    const hostname = window.location.hostname;
    if (hostname.includes('temu.com')) {
        return 'temu';
    } else if (hostname.includes('amazon.')) {
        return 'amazon';
    } else if (hostname.includes('1688.com')) {
        return '1688';
    } else if (hostname.includes('yiwugo.com')) {
        return 'yiwugo';
    } else if (hostname.includes('pinduoduo.com')) {
        return 'pdd_pifa';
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
        return true; // 仅在处理并返回响应时保持消息通道
    }
    return false; // 其他消息不占用通道，避免误报 “message port closed”
});

// 初始化日志 - 确保在页面加载时输出
(function () {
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
    // 保留完整 URL（去掉 hash），避免丢失平台必需的 query 参数
    const href = window.location.href || '';
    return href.split('#')[0];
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
    } else if (site === '1688') {
        // 1688 商品标题选择器 - 优先级重排
        const selectors1688 = [
            '.title-content', // 新版精准长标题
            '.title-text',
            '.d-title',
            'h1.title',
            '[class*="title--"]',
            '[class*="product-title"]',
            'h1' // h1 往往是公司名，放最后兜底
        ];
        for (const sel of selectors1688) {
            const el = document.querySelector(sel);
            if (el && el.textContent.trim()) {
                const text = el.textContent.trim();
                // 排除明显的公司名特征 (通常包含 "公司" 或 "有限")
                if (sel === 'h1' && (text.includes('公司') || text.includes('有限'))) continue;
                return text;
            }
        }
    } else if (site === 'pdd_pifa') {
        const pddSelectors = [
            '.goods-n-title',
            '.goods-name',
            'h1',
            '.title'
        ];
        for (const sel of pddSelectors) {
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
    } else if (site === '1688') {
        return get1688Images();
    } else if (site === 'yiwugo') {
        return getYiwugoImages();
    } else if (site === 'pdd_pifa') {
        return getPddPifaImages();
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

    console.log('[TemuTools] Starting Amazon image extraction...');

    // 方法0: 优先尝试从脚本数据提取（最高质量，最全）
    const scriptImages = extractAmazonImagesFromScript();
    if (scriptImages.length > 0) {
        console.log(`[TemuTools] Extracted ${scriptImages.length} images from page script`);
        scriptImages.forEach(imgUrl => {
            // 清理 URL 获取原图
            let url = imgUrl;

            // 移除所有尺寸参数
            if (url && (url.includes('media-amazon.com') || url.includes('images-na.ssl-images-amazon.com') || url.includes('images.amazon.com'))) {
                const cleanUrl = url.replace(/\._AC_[A-Z]+\d+_(\._AC_[A-Z]+\d+_)*/g, '');
                if (cleanUrl && cleanUrl.match(/\.(jpg|jpeg|png|webp)$/i)) {
                    url = cleanUrl;
                    console.log(`[TemuTools] Cleaned URL: ${url}`);
                }
            }

            if (isValidAmazonUrl(url)) {
                const cleanUrlKey = url.split('?')[0].split('#')[0];
                if (!seenUrls.has(cleanUrlKey)) {
                    imageArray.push({
                        url: url,
                        isDuplicate: false
                    });
                    seenUrls.add(cleanUrlKey);
                }
            }
        });

        // 如果脚本提取成功，直接返回，不再使用 DOM 方法
        // 这样可以避免低质量的缩略图被混入结果
        if (imageArray.length > 0) {
            console.log(`[TemuTools] Script extraction successful, returning ${imageArray.length} high-res images`);
            return imageArray.slice(0, CONFIG.maxImages);
        }
    }

    // ======= 以下是备用方法，只在脚本提取失败时执行 =======
    console.log('[TemuTools] Script extraction failed, falling back to DOM methods...');

    // Amazon 商品图片结构：需要找到所有缩略图，然后提取对应的原图
    // 尝试多个可能的选择器

    // 方法1: 从 #altImages ul li 获取（最常用的缩略图列表）
    let thumbnailList = document.querySelector('#altImages ul');
    if (thumbnailList) {
        console.log('[TemuTools] Found #altImages ul');
        const listItems = thumbnailList.querySelectorAll('li');
        console.log(`[TemuTools] Found ${listItems.length} items in #altImages`);

        listItems.forEach((li, idx) => {
            const img = li.querySelector('img');
            if (img) {
                const rect = img.getBoundingClientRect();
                // 放宽条件，只要不是太小就接受
                if (rect.width >= 30 && rect.height >= 30) {
                    // 检查是否是按钮或图标（更宽松的检查）
                    const isButton = li.closest('button') || li.querySelector('button[aria-label*="zoom"], button[aria-label*="Zoom"]');
                    const isIcon = rect.width < 50 && rect.height < 50 && li.querySelector('svg');

                    if (!isButton && !isIcon) {
                        let url = getAmazonOriginalImageUrl(img);
                        if (url && isValidAmazonUrl(url)) {
                            const cleanUrl = url.split('?')[0].split('#')[0];
                            if (!seenUrls.has(cleanUrl)) {
                                imageArray.push({
                                    url: url,
                                    isDuplicate: false
                                });
                                seenUrls.add(cleanUrl);
                                console.log(`[TemuTools] Image ${imageArray.length} from #altImages li[${idx}]: ${url.substring(0, 80)}...`);
                            }
                        }
                    } else {
                        console.log(`[TemuTools] Skipping li[${idx}] (button/icon)`);
                    }
                }
            }
        });
    }

    // 方法2: 从 #imageBlock_feature_div 获取
    if (imageArray.length === 0) {
        const imageBlock = document.querySelector('#imageBlock_feature_div');
        if (imageBlock) {
            console.log('[TemuTools] Found #imageBlock_feature_div');
            const ul = imageBlock.querySelector('ul');
            if (ul) {
                const listItems = ul.querySelectorAll('li');
                console.log(`[TemuTools] Found ${listItems.length} items in imageBlock ul`);

                listItems.forEach((li, idx) => {
                    const img = li.querySelector('img');
                    if (img) {
                        const rect = img.getBoundingClientRect();
                        if (rect.width >= 30 && rect.height >= 30) {
                            const isButton = li.closest('button') || li.querySelector('button[aria-label*="zoom"]');
                            const isIcon = rect.width < 50 && rect.height < 50 && li.querySelector('svg');

                            if (!isButton && !isIcon) {
                                let url = getAmazonOriginalImageUrl(img);
                                if (url && isValidAmazonUrl(url)) {
                                    const cleanUrl = url.split('?')[0].split('#')[0];
                                    if (!seenUrls.has(cleanUrl)) {
                                        imageArray.push({
                                            url: url,
                                            isDuplicate: false
                                        });
                                        seenUrls.add(cleanUrl);
                                        console.log(`[TemuTools] Image ${imageArray.length} from imageBlock li[${idx}]: ${url.substring(0, 80)}...`);
                                    }
                                }
                            }
                        }
                    }
                });
            }
        }
    }

    // 方法3: 从所有包含 data-a-dynamic-image 的图片获取（在图片容器内）
    if (imageArray.length === 0) {
        console.log('[TemuTools] Fallback: searching all images with data-a-dynamic-image in image containers');
        const imageContainers = document.querySelectorAll('#imageBlock_feature_div, #main-image-container, #imageBlock, #altImages');
        imageContainers.forEach(container => {
            const dynamicImgs = container.querySelectorAll('img[data-a-dynamic-image]');
            console.log(`[TemuTools] Found ${dynamicImgs.length} images with data-a-dynamic-image in container`);

            dynamicImgs.forEach((img, idx) => {
                const rect = img.getBoundingClientRect();
                if (rect.width >= 30 && rect.height >= 30) {
                    let url = getAmazonOriginalImageUrl(img);
                    if (url && isValidAmazonUrl(url)) {
                        const cleanUrl = url.split('?')[0].split('#')[0];
                        if (!seenUrls.has(cleanUrl)) {
                            imageArray.push({
                                url: url,
                                isDuplicate: false
                            });
                            seenUrls.add(cleanUrl);
                            console.log(`[TemuTools] Image ${imageArray.length} from dynamic image[${idx}]: ${url.substring(0, 80)}...`);
                        }
                    }
                }
            });
        });
    }

    // 方法4: 最后备用 - 从主图获取
    if (imageArray.length === 0) {
        console.log('[TemuTools] Last fallback: trying main image');
        const mainImage = document.querySelector('#landingImage, #imgBlkFront');
        if (mainImage) {
            let url = getAmazonOriginalImageUrl(mainImage);
            if (url && isValidAmazonUrl(url)) {
                // 再次确保不重复
                const cleanUrl = url.split('?')[0].split('#')[0];
                if (!seenUrls.has(cleanUrl)) {
                    imageArray.push({
                        url: url,
                        isDuplicate: false
                    });
                    console.log('[TemuTools] Found main image (original)');
                }
            }
        }
    }

    console.log(`[TemuTools] Total Amazon original images found: ${imageArray.length}`);
    return imageArray.slice(0, CONFIG.maxImages);
}

// 从脚本中提取 Amazon 图片（最可靠的方法）
function extractAmazonImagesFromScript() {
    const images = [];
    try {
        // 查找包含 colorImages 的脚本
        const scripts = document.getElementsByTagName('script');
        for (let i = 0; i < scripts.length; i++) {
            const content = scripts[i].textContent;
            if (content && content.includes('colorImages')) {
                // 使用正则提取 hiRes URL
                // 匹配模式: "hiRes":"https://..."
                const hiResRegex = /"hiRes"\s*:\s*"([^"]+)"/g;
                let match;
                while ((match = hiResRegex.exec(content)) !== null) {
                    if (match[1]) {
                        images.push(match[1]);
                    }
                }

                // 如果找到了 hiRes 图片，就停止查找
                if (images.length > 0) {
                    console.log(`[TemuTools] Found ${images.length} hiRes images in script`);
                    break;
                }
            }
        }
    } catch (e) {
        console.log('[TemuTools] Error parsing script images:', e);
    }
    return images;
}

// 专门用于从 Amazon 图片元素提取原图URL的函数
function getAmazonOriginalImageUrl(img) {
    let url = null;

    // 1. 优先从 imgTagWrapper 的 data-old-hires 获取最高清原图
    let wrapper = img.closest('[class*="imgTagWrapper"], [class*="imgTag"], [id*="imgTag"]');
    if (!wrapper) {
        // 尝试查找父元素中的 imgTagWrapper
        let parent = img.parentElement;
        let checked = 0;
        while (parent && checked < 5) {
            if (parent.classList && (parent.classList.toString().includes('imgTagWrapper') || parent.classList.toString().includes('imgTag'))) {
                wrapper = parent;
                break;
            }
            parent = parent.parentElement;
            checked++;
        }
    }

    if (wrapper) {
        const oldHires = wrapper.getAttribute('data-old-hires');
        if (oldHires) {
            url = oldHires;
            // 处理相对 URL
            if (url.startsWith('//')) url = 'https:' + url;
            if (url.startsWith('/')) url = 'https://m.media-amazon.com' + url;
        }
    }

    // 2. 从 data-a-dynamic-image 获取最大尺寸的原图
    if (!url) {
        const dynamicImage = img.getAttribute('data-a-dynamic-image');
        if (dynamicImage) {
            try {
                const data = JSON.parse(dynamicImage);
                if (typeof data === 'object' && !Array.isArray(data)) {
                    // 找到最大尺寸的图片URL
                    let maxSize = 0;
                    let bestUrl = null;
                    let bestDims = null;

                    for (const [imgUrl, dimensions] of Object.entries(data)) {
                        if (Array.isArray(dimensions) && dimensions.length >= 2) {
                            const size = dimensions[0] * dimensions[1];
                            if (size > maxSize) {
                                maxSize = size;
                                bestUrl = imgUrl;
                                bestDims = dimensions;
                            }
                        }
                    }

                    if (bestUrl) {
                        // 确保URL是完整的（处理相对URL）
                        url = bestUrl;
                        if (url.startsWith('//')) url = 'https:' + url;
                        if (url.startsWith('/')) url = 'https://m.media-amazon.com' + url;

                        console.log(`[TemuTools] Extracted from data-a-dynamic-image (${bestDims[0]}x${bestDims[1]}, ${maxSize}px²): ${url.substring(0, 80)}...`);
                    } else {
                        console.log(`[TemuTools] data-a-dynamic-image found but no valid URL extracted`);
                    }
                }
            } catch (e) {
                console.log('[TemuTools] Failed to parse data-a-dynamic-image:', e);
            }
        }
    }

    // 3. 检查父元素中的 data-a-dynamic-image
    if (!url) {
        let parent = img.parentElement;
        let checked = 0;
        while (parent && checked < 3) {
            const parentDynamic = parent.getAttribute('data-a-dynamic-image');
            if (parentDynamic) {
                try {
                    const data = JSON.parse(parentDynamic);
                    if (typeof data === 'object' && !Array.isArray(data)) {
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
                            console.log(`[TemuTools] Extracted from parent data-a-dynamic-image (${maxSize}px²): ${url.substring(0, 80)}...`);
                            break;
                        }
                    }
                } catch (e) {
                    // 继续查找
                }
            }
            parent = parent.parentElement;
            checked++;
        }
    }

    // 4. 如果没有 data-a-dynamic-image，尝试从 src 获取
    if (!url) {
        url = img.getAttribute('data-old-src') ||
            img.getAttribute('data-src') ||
            img.getAttribute('data-lazy-src') ||
            img.src;

        if (url) {
            // 处理相对 URL
            if (url.startsWith('//')) url = 'https:' + url;
            if (url.startsWith('/')) url = window.location.origin + url;
        }
    }

    // 5. 清理 Amazon URL，移除所有尺寸参数以获取原图
    if (url && (url.includes('media-amazon.com') || url.includes('images-na.ssl-images-amazon.com') || url.includes('images.amazon.com'))) {
        // Amazon URL 格式示例:
        // https://m.media-amazon.com/images/I/71ABC123DEF._AC_SL1500_.jpg (有尺寸限制)
        // https://m.media-amazon.com/images/I/71ABC123DEF.jpg (原图，无尺寸限制)

        // 使用正则表达式移除所有 ._AC_XXX_ 格式的尺寸参数
        // 匹配模式: \.(_AC_[A-Z]+\d+_)+ 在文件扩展名之前
        const cleanUrl = url.replace(/\._AC_[A-Z]+\d+_(\._AC_[A-Z]+\d+_)*/g, '');

        if (cleanUrl && cleanUrl.match(/\.(jpg|jpeg|png|webp)$/i)) {
            console.log(`[TemuTools] Cleaned Amazon URL to get original: ${cleanUrl.substring(0, 80)}...`);
            url = cleanUrl;
        } else {
            console.log(`[TemuTools] Failed to clean URL, using original: ${url.substring(0, 80)}...`);
        }
    }

    return url;
}

function getAmazonImageUrl(img) {
    let url = null;

    // 1. 优先处理 data-a-dynamic-image (Amazon 的 JSON 格式图片数据)
    // 这个属性包含多个尺寸的图片URL，选择最大的
    const dynamicImage = img.getAttribute('data-a-dynamic-image');
    if (dynamicImage) {
        try {
            const data = JSON.parse(dynamicImage);
            if (typeof data === 'object' && !Array.isArray(data)) {
                // data-a-dynamic-image 格式: { "url1": [width, height], "url2": [width, height] }
                // 选择最大尺寸的图片（原图）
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
                    console.log(`[TemuTools] Extracted from data-a-dynamic-image (size: ${maxSize}): ${url.substring(0, 60)}...`);
                }
            }
        } catch (e) {
            console.log('[TemuTools] Failed to parse data-a-dynamic-image:', e);
        }
    }

    // 2. 检查父元素或兄弟元素中的 data-a-dynamic-image
    if (!url) {
        let parent = img.parentElement;
        let checked = 0;
        while (parent && checked < 3) { // 向上查找3层
            const parentDynamic = parent.getAttribute('data-a-dynamic-image');
            if (parentDynamic) {
                try {
                    const data = JSON.parse(parentDynamic);
                    if (typeof data === 'object' && !Array.isArray(data)) {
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
                            console.log(`[TemuTools] Extracted from parent data-a-dynamic-image (size: ${maxSize})`);
                            break;
                        }
                    }
                } catch (e) {
                    // 继续查找
                }
            }
            parent = parent.parentElement;
            checked++;
        }
    }

    // 3. 如果没有从 data-a-dynamic-image 获取，尝试其他属性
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

    // 清理 Amazon 图片 URL，获取原图（移除所有尺寸限制）
    try {
        if (url.includes('media-amazon.com') || url.includes('images-na.ssl-images-amazon.com') || url.includes('images.amazon.com')) {
            // Amazon 图片 URL 格式示例:
            // .../images/I/.../._AC_SL150_.jpg (缩略图)
            // .../images/I/.../._AC_SL1500_.jpg (大图)
            // .../images/I/.../._AC_UL1500_.jpg (原图)

            // 移除所有尺寸限制，获取原图
            // 先尝试替换为最大尺寸
            url = url.replace(/_AC_SL\d+_/g, '_AC_SL2000_');  // 替换为2000px
            url = url.replace(/_AC_UL\d+_/g, '_AC_UL2000_');
            url = url.replace(/_AC_SX\d+_/g, '_AC_SX2000_');
            url = url.replace(/_AC_SY\d+_/g, '_AC_SY2000_');

            // 如果URL中没有尺寸参数，尝试添加或确保是原图
            // 有些URL可能已经是原图，不需要修改
            if (!url.match(/_AC_[SLUXSY]\d+_/)) {
                // 如果完全没有尺寸参数，可能是原图，保持原样
                console.log('[TemuTools] URL has no size parameter, assuming original');
            }
        }
    } catch (e) {
        console.log('[TemuTools] Error processing Amazon URL:', e);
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
function get1688Images() {
    const imageArray = [];
    const seenUrls = new Set();

    console.log('[TemuTools] Starting 1688 image extraction (Fixed)...');

    // 1. 定义高优选择器组合
    const primarySelectors = [
        '.img-list-wrapper img', // 缩略图列表内的图片
        '.od-gallery-img',       // 1688 专用主图类名
        '.pc-detail-gallery img' // 备用主图区域
    ];

    let allPossibleImgs = [];
    primarySelectors.forEach(selector => {
        const found = document.querySelectorAll(selector);
        if (found.length > 0) {
            allPossibleImgs = allPossibleImgs.concat(Array.from(found));
        }
    });

    if (allPossibleImgs.length > 0) {
        allPossibleImgs.forEach(img => {
            // 过滤：视频标识检测
            // 检查父级或祖父级是否有 prepic-video 类名
            const isVideo = img.closest('.prepic-video') ||
                img.closest('[class*="video"]') ||
                img.classList.contains('video-icon') ||
                (img.src && img.src.includes('tps-')); // 排除阿里系统图标

            if (isVideo) {
                console.log('[TemuTools] Skipping 1688 component image/video icon');
                return;
            }

            let url = get1688OriginalImageUrl(img);
            if (url && !seenUrls.has(url)) {
                // 仅对最终结果做极小的尺寸兜底
                imageArray.push({ url, isDuplicate: false });
                seenUrls.add(url);
            }
        });
    }

    // 2. 补救措施：如果主图仍然找不到，则扫描较大尺寸的图片
    if (imageArray.length < 2) {
        console.log('[TemuTools] Low count, fallback to large image scan...');
        const allImgs = document.querySelectorAll('img');
        allImgs.forEach(img => {
            const rect = img.getBoundingClientRect();
            if (rect.width > 200 || rect.height > 200) {
                let url = get1688OriginalImageUrl(img);
                if (url && !seenUrls.has(url)) {
                    imageArray.push({ url, isDuplicate: false });
                    seenUrls.add(url);
                }
            }
        });
    }

    return imageArray.slice(0, CONFIG.maxImages);
}

function get1688OriginalImageUrl(img) {
    if (!img) return null;

    // 排除特定非商品图
    const altText = img.getAttribute('alt') || '';
    if (altText.includes('定制') || altText.includes('客服')) return null;

    // 1688 常用懒加载属性
    let url = img.getAttribute('data-lazy-src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('src');

    if (!url) return null;

    // 处理协议
    if (url.startsWith('//')) url = 'https:' + url;

    // 极强高清化正则：处理 alicdn 多重后缀
    if (url.includes('alicdn.com')) {
        // 先移除所有格式后缀（jpg_60x60.jpg, .webp 等）
        // 关键：保留基础路径，然后根据原始特征补齐扩展名
        const baseMatch = url.match(/^(.*?\.(jpg|png|jpeg|webp))/i);
        if (baseMatch) {
            url = baseMatch[1];
            // 如果是以 .webp 结尾，尝试转为 .jpg (1688 常用技巧)
            if (url.toLowerCase().endsWith('.webp')) {
                url = url.slice(0, -5) + '.jpg';
            }
        }

        // 二次清理：移除可能残余的 alicdn 缩略参数
        url = url.replace(/_(\d+x\d+.*$)|(\.jpg_.*$)|(\.png_.*$)/gi, '');
        if (!url.match(/\.(jpg|png|jpeg)$/i)) {
            url += '.jpg'; // 兜底补齐
        }
    }

    // 过滤掉已知的非商品图（如 loading, spacer, logo）
    if (url.includes('spacer.gif') || url.includes('loading.gif') || url.includes('tps-') || url.includes('lib/v2')) {
        return null;
    }

    return url;
}

function getYiwugoImages() {
    const imageArray = [];
    const seenUrls = new Set();

    console.log('[TemuTools] Starting Yiwugo image extraction...');

    // 1. 主图轮播 (Swiper)
    const swiperImgs = document.querySelectorAll('.swiper-wrapper .product-pic, .swiper-slide img');
    swiperImgs.forEach(img => {
        // 过滤视频项：检查元素本身或其父级是否包含 'videopic' 类
        const isVideo = img.classList.contains('videopic') ||
            img.closest('.videopic') ||
            img.parentElement.classList.contains('videopic');

        if (isVideo) return;

        let url = getYiwugoOriginalImageUrl(img);
        if (url && !seenUrls.has(url)) {
            imageArray.push({ url, isDuplicate: false });
            seenUrls.add(url);
        }
    });

    // 2. 详情页图片
    const detailContainer = document.querySelector('#product_detail, .product-detail, #desc, .detail_content');
    if (detailContainer) {
        const detailImgs = detailContainer.querySelectorAll('img');
        detailImgs.forEach(img => {
            let url = getYiwugoOriginalImageUrl(img);
            if (url && !seenUrls.has(url)) {
                imageArray.push({ url, isDuplicate: false });
                seenUrls.add(url);
            }
        });
    }

    // 3. 兜底扫描
    if (imageArray.length < 5) {
        const allImgs = document.querySelectorAll('img');
        allImgs.forEach(img => {
            const rect = img.getBoundingClientRect();
            if (rect.width > 200 || rect.height > 200) {
                let url = getYiwugoOriginalImageUrl(img);
                if (url && !seenUrls.has(url) && url.includes('yiwugo.com')) {
                    imageArray.push({ url, isDuplicate: false });
                    seenUrls.add(url);
                }
            }
        });
    }

    return imageArray.slice(0, CONFIG.maxImages);
}

function getYiwugoOriginalImageUrl(img) {
    if (!img) return null;

    let url = img.getAttribute('data-lazy-src') ||
        img.getAttribute('data-src') ||
        img.src;

    if (!url) return null;

    // 协议补齐
    if (url.startsWith('//')) url = 'https:' + url;

    // 义乌购 OSS 高清化：移除 ?x-oss-process=...
    if (url.includes('yiwugo.com') && url.includes('?x-oss-process=')) {
        url = url.split('?')[0];
    }

    // 过滤已知干扰项
    if (url.includes('qrcode') || url.includes('logo') || url.includes('icon')) {
        return null;
    }

    return url;
}

// ====== 拼多多批发 (Pinduoduo Wholesale) 专项提取逻辑 ======

function getPddPifaImages() {
    const imageArray = [];
    const seenUrls = new Set();

    console.log('[TemuTools] >>> 拼多多批发提取引擎启动 <<<');

    // 1. 核心目标：抓取轮播主图 (.goods-img)
    // 根据用户需求，此处仅抓取主图列表，不加载详情长图
    const galleryImgs = document.querySelectorAll('.goods-img');
    console.log(`[TemuTools] 探测到潜在主图数量: ${galleryImgs.length}`);

    galleryImgs.forEach((img, idx) => {
        // 视频过滤逻辑：
        // 检查图片所在的幻灯片容器是否包含 video 标签或播放图标（Play Icon）
        const slideContainer = img.closest('[class*="Car_slide_"]') || img.parentElement;
        const hasVideo = slideContainer && (
            slideContainer.querySelector('video') ||
            slideContainer.querySelector('[class*="play"]') ||
            slideContainer.querySelector('[class*="video"]')
        );

        if (hasVideo) {
            console.log(`[TemuTools] 跳过第 ${idx + 1} 张图：探测到视频特征`);
            return;
        }

        // 详情长图过滤：
        // 拼多多批发的详情图通常带有 .goodsIntroImg 类或在 .DCImg 容器中
        const isDetailImg = img.classList.contains('goodsIntroImg') || img.closest('.DCImg');
        if (isDetailImg) {
            console.log(`[TemuTools] 跳过第 ${idx + 1} 张图：识别为详情页长图`);
            return;
        }

        let url = getPddPifaOriginalImageUrl(img);
        if (url && !seenUrls.has(url)) {
            imageArray.push({ url, isDuplicate: false });
            seenUrls.add(url);
        }
    });

    console.log(`[TemuTools] 拼多多批发主图提取完毕，共 ${imageArray.length} 张`);
    return imageArray.slice(0, 30); // 主图通常不超过 20 张，取 30 张以包容特殊情况
}

function getPddPifaOriginalImageUrl(img) {
    if (!img) return null;

    // 拼多多批发常用的图片属性
    let url = img.getAttribute('data-src') ||
        img.getAttribute('data-lazy-src') ||
        img.src;

    if (!url) return null;

    // 格式化与高清化
    if (url.includes('pddpic.com')) {
        // 剥离 imageMogr2/webp 等压缩参数
        url = url.split('?')[0];

        // 移除可能的尺寸后缀 (如 _800x800.jpg)
        url = url.replace(/_\d+x\d+\.(jpg|jpeg|png|webp|gif)$/i, '.$1');
    }

    if (url.startsWith('//')) url = 'https:' + url;

    // 过滤 UI 与干扰项
    const lowerUrl = url.toLowerCase();
    if (lowerUrl.includes('logo') || lowerUrl.includes('icon') || lowerUrl.includes('qrcode')) {
        return null;
    }

    return url;
}

// IIFE 结束
})();
