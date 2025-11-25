// content.js - Temu Product Scraper

// Configuration
const CONFIG = {
    maxImages: 30,
    minImageSize: 50, // px
    ignoredPatterns: [
        'icon', 'logo', 'avatar', 'badge', 'ad-image', 
        'favicon', 'sprite', 'video', '.mp4', '.mov', 
        '/16x16/', '/20x20/', '/32x32/'
    ],
    gallerySelectors: [
        '[class*="goodsDetailInfo"]',
        '[class*="goods-gallery"]', 
        '[class*="GoodsImage"]',
        '[class*="productImage"]',
        '[class*="ImageCarousel"]',
        '[class*="MainImage"]',
        '[class*="ProductGallery"]',
        '[data-testid*="gallery"]',
        '[class*="thumbnails"]',
        '[class*="thumb-list"]',
        '[class*="swiper-wrapper"]'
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
    return {
        title: getTitle(),
        url: getCleanUrl(),
        images: getImages()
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
    const imageSet = new Set();
    
    // 1. Try finding the specific gallery container first (Highest Accuracy)
    let containerFound = false;
    for (const selector of CONFIG.gallerySelectors) {
        const container = document.querySelector(selector);
        if (container) {
            const images = container.querySelectorAll('img');
            if (images.length > 0) {
                extractFromElements(images, imageSet);
                containerFound = true;
                // If we found a gallery and got images, we might stop or continue to find more
                if (imageSet.size > 5) break; 
            }
        }
    }

    // 2. Fallback: Scan entire document if gallery didn't yield enough
    if (imageSet.size < 3) {
        const allImages = document.querySelectorAll('img');
        extractFromElements(allImages, imageSet, true); // true = perform strict size/position checks
    }

    return Array.from(imageSet).slice(0, CONFIG.maxImages);
}

function extractFromElements(elements, set, strictMode = false) {
    const candidates = [];

    elements.forEach(img => {
        const src = getHighestResUrl(img);
        if (!src) return;

        if (strictMode) {
            if (!isValidImageElement(img)) return;
        }

        if (isValidUrl(src)) {
            // Store candidate with position info for sorting
            const rect = img.getBoundingClientRect();
            candidates.push({
                src: src,
                top: rect.top,
                size: rect.width * rect.height
            });
        }
    });

    // Sort by relevance (Usually top-most and large images are main product images)
    if (strictMode) {
        candidates.sort((a, b) => {
            // Prefer images near the top (but not negative/hidden)
            const topScoreA = a.top > 0 ? a.top : 10000;
            const topScoreB = b.top > 0 ? b.top : 10000;
            return topScoreA - topScoreB;
        });
    }

    candidates.forEach(c => set.add(c.src));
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
