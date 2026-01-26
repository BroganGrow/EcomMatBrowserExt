/**
 * 选品素材管理 - 浏览器扩展
 * 
 * @author 黄碧冠
 * @email 1057234389@qq.com
 * @copyright 版权所有，未经授权不得用于商业用途
 * 
 * 如需商业使用或授权，请联系作者：1057234389@qq.com
 */

// State
let productInfo = null;
let selectedImages = new Set();
let currentPlatform = 'Unknown'; // 'Amazon' or 'Temu'
let productTypes = [];
let selectedProductType = '';
const defaultProductTypes = [
    { code: 'CD', name: '卡片' },
    { code: 'ST', name: '贴纸' },
    { code: 'HK', name: '贺卡' },
    { code: 'WR', name: '墙纸' },
    { code: 'SC', name: '手账' }
];
let titleTouched = false;
let typeTouched = false;
const DEFAULT_ENDPOINT = 'http://127.0.0.1:17890';
const DEFAULT_TOKEN = 'temu-workbench-local-token';

const ICON_ZIP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v13H3V8" /><path d="M1 3h22v5H1z" /><path d="M10 12h4" /><path d="M10 16h4" /></svg>';
const ICON_DOWNLOAD_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></svg>';

// DOM Elements
const elements = {
    productInfo: document.getElementById('productInfo'),
    imageList: document.getElementById('imageList'),
    imageCount: document.getElementById('imageCount'),
    selectedCount: document.getElementById('selectedCount'),
    selectAll: document.getElementById('selectAll'),
    folderName: document.getElementById('folderName'),
    previewPath: document.getElementById('previewPath'),
    downloadBtn: document.getElementById('downloadBtn'),
    packBtn: document.getElementById('packBtn'),
    sendWorkbenchBtn: document.getElementById('sendWorkbenchBtn'),
    status: document.getElementById('status'),
    saveAsToggle: document.getElementById('saveAsToggle'),
    filenameTemplate: document.getElementById('filenameTemplate'),
    workbenchEndpoint: document.getElementById('workbenchEndpoint'),
    workbenchToken: document.getElementById('workbenchToken'),
    infoBtn: document.getElementById('infoBtn'),
    infoPanel: document.getElementById('infoPanel'),
    closeInfoBtn: document.getElementById('closeInfoBtn'),
    settingsBtn: document.getElementById('settingsBtn'),
    settingsPanel: document.getElementById('settingsPanel'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    platformBadge: document.getElementById('platformBadge'),
    platformName: document.getElementById('platformName'),
    appVersion: document.getElementById('appVersion'),
    showIndividualDownload: document.getElementById('showIndividualDownload'),
    checkWorkbenchBtn: document.getElementById('checkWorkbenchBtn'),
    workbenchStatus: document.getElementById('workbenchStatus'),
    connectionHint: document.getElementById('connectionHint'),
    applyDefaultEndpoint: document.getElementById('applyDefaultEndpoint'),
    applyDefaultToken: document.getElementById('applyDefaultToken'),
    retryHealthBtn: document.getElementById('retryHealthBtn'),
    openWorkbenchBtn: document.getElementById('openWorkbenchBtn'),
    globalLoading: document.getElementById('globalLoading'),
    loadingContent: document.getElementById('loadingContent'),
    errorContent: document.getElementById('errorContent'),
    errorTitle: document.getElementById('errorTitle'),
    errorMessage: document.getElementById('errorMessage'),
    productTypeSelect: document.getElementById('productTypeSelect'),
    productTitleInput: document.getElementById('productTitleInput'),
    titleEditModal: document.getElementById('titleEditModal'),
    titleEditInput: document.getElementById('titleEditInput'),
    titleEditCount: document.getElementById('titleEditCount'),
    titleEditOriginalTitle: document.getElementById('titleEditOriginalTitle'),
    titleEditCancel: document.getElementById('titleEditCancel'),
    titleEditConfirm: document.getElementById('titleEditConfirm'),
    main: document.querySelector('main'),
    footer: document.querySelector('footer')
};

// Hover preview
const previewOverlay = (() => {
    const wrapper = document.createElement('div');
    wrapper.className = 'image-hover-preview hidden';
    const img = document.createElement('img');
    wrapper.appendChild(img);
    document.body.appendChild(wrapper);
    return { wrapper, img };
})();
let previewTimer = null;
let currentPreviewSrc = null;  // 当前预览的图片URL
let isPreviewVisible = false;  // 预览是否可见

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    loadSettings();
    loadVersion();
    await initProductData();
    setupEventListeners();
});

// Settings Management
function loadSettings() {
    chrome.storage.local.get(['folderName', 'saveAsEnabled', 'filenameTemplate', 'showIndividualDownload', 'workbenchEndpoint', 'workbenchToken', 'productType'], (result) => {
        if (result.folderName) {
            elements.folderName.value = result.folderName;
            elements.previewPath.textContent = result.folderName;
        }
        if (result.filenameTemplate) {
            elements.filenameTemplate.value = result.filenameTemplate;
        }
        if (elements.workbenchEndpoint) {
            elements.workbenchEndpoint.value = result.workbenchEndpoint || DEFAULT_ENDPOINT;
        }
        if (elements.workbenchToken) {
            elements.workbenchToken.value = result.workbenchToken || DEFAULT_TOKEN;
        }
        selectedProductType = result.productType || '';
        const saveAsEnabled = Boolean(result.saveAsEnabled);
        if (elements.saveAsToggle) {
            elements.saveAsToggle.checked = saveAsEnabled;
        }
        // 加载单独下载按钮显示设置
        const showIndividual = Boolean(result.showIndividualDownload);
        if (elements.showIndividualDownload) {
            elements.showIndividualDownload.checked = showIndividual;
        }
        // 根据设置显示/隐藏单独下载按钮
        if (elements.downloadBtn) {
            elements.downloadBtn.style.display = showIndividual ? 'flex' : 'none';
        }

        // 初始化状态文本
        if (elements.workbenchStatus) {
            elements.workbenchStatus.textContent = '未检测';
            elements.workbenchStatus.style.color = '#999';
        }

        // 拉取产品类型
        fetchProductTypes(elements.workbenchEndpoint?.value || 'http://127.0.0.1:17890');
        checkWorkbenchHealth(true);
    });
}

// Load version from manifest
function loadVersion() {
    const manifestData = chrome.runtime.getManifest();
    if (elements.appVersion) {
        elements.appVersion.textContent = `v${manifestData.version}`;
    }
}

function saveSettings() {
    const folder = elements.folderName.value.trim() || 'Temu';
    const template = elements.filenameTemplate.value.trim() || '主图{no}';
    const workbenchEndpoint = elements.workbenchEndpoint?.value.trim() || 'http://127.0.0.1:17890';
    const workbenchToken = elements.workbenchToken?.value.trim() || 'temu-workbench-local-token';

    chrome.storage.local.set({
        folderName: folder,
        filenameTemplate: template,
        workbenchEndpoint,
        workbenchToken
    });

    elements.previewPath.textContent = folder;
    return { folder, template, workbenchEndpoint, workbenchToken };
}

function formatFilename(template, index, title, id = '') {
    const no = index + 1;
    let name = template
        .replace('{no}', no)
        .replace('{title}', title)
        .replace('{id}', id);

    // Sanitize filename
    return name.replace(/[<>:"/\\|?*]/g, '_').substring(0, 100); // Limit length
}

// Data Initialization
async function initProductData(retryCount = 0) {
    // 每次开始时先显示中心加载状态
    if (elements.loadingContent) {
        elements.loadingContent.classList.remove('hidden');
    }
    if (elements.errorContent) elements.errorContent.classList.add('hidden');
    if (elements.globalLoading) elements.globalLoading.classList.remove('fade-out');

    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        // 处理 about:blank 或 正在加载中 的极端情况
        const isTransientPage = !tab.url || tab.url === 'about:blank';
        const isTargetSite = tab.url && (tab.url.includes('temu.com') || tab.url.includes('amazon.') || tab.url.includes('1688.com') || tab.url.includes('yiwugo.com') || tab.url.includes('pinduoduo.com'));

        if (isTransientPage || (!isTargetSite && retryCount < 20)) {
            console.log(`[TemuTools] 探测到过渡页面或正在跳转 (Retry: ${retryCount})...`);
            // 如果是频繁刷新的情况，等待稍后再试，最多重试 20 次（由用户设置）
            setTimeout(() => initProductData(retryCount + 1), 300);
            return;
        }

        // 基本域名校验
        if (!isTargetSite) {
            renderError('请在 Temu, Amazon, 1688, 义乌购 或 拼多多批发详情页内使用');
            return;
        }

        // 深度路由校验：如果是目标网站但不是详情页
        if (!isProductPage(tab.url)) {
            renderError('非商品详情页不可使用');
            return;
        }

        // 增强版：带超时的消息发送 (3秒超时)
        const sendMessageWithTimeout = (tabId, message, timeoutMs = 3000) => {
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    reject(new Error('消息请求超时 (Content Script 可能未响应)'));
                }, timeoutMs);

                chrome.tabs.sendMessage(tabId, message, (response) => {
                    clearTimeout(timer);
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message));
                    } else {
                        resolve(response);
                    }
                });
            });
        };

        // 首次尝试获取数据
        console.log('[TemuTools] 准备发送 getProductInfo 消息...');
        try {
            const response = await sendMessageWithTimeout(tab.id, { action: 'getProductInfo' });
            if (response) {
                console.log('[TemuTools] 成功获取响应数据');
                handleSuccessfulResponse(response, tab.url);
            } else {
                renderError('未能提取到有效的商品信息，请刷新页面重试');
            }
        } catch (error) {
            const errorMsg = error.message;
            console.warn('[TemuTools] 消息发送异常:', errorMsg);

            // 如果是脚本未激活或超时，尝试自愈注入
            if (errorMsg.includes('Receiving end does not exist') ||
                errorMsg.includes('Could not establish connection') ||
                errorMsg.includes('超时')) {

                console.log('[TemuTools] 尝试执行自愈注入 (Injection)...');
                const statusText = elements.loadingContent?.querySelector('p');
                if (statusText) statusText.textContent = '正在尝试智能激活...';

                const success = await injectContentScript(tab.id);
                if (success) {
                    console.log('[TemuTools] 注入成功，500ms后发起终轮请求');
                    // 给脚本一点初始化时间，然后最后一次尝试获取数据
                    setTimeout(async () => {
                        try {
                            const finalResponse = await sendMessageWithTimeout(tab.id, { action: 'getProductInfo' }, 5000);
                            if (finalResponse) {
                                handleSuccessfulResponse(finalResponse, tab.url);
                            } else {
                                renderError('激活成功但未能找到数据，可能是非商详页或加载未完成');
                            }
                        } catch (finalError) {
                            renderError('激活并重试失败: ' + finalError.message);
                        }
                    }, 500);
                } else {
                    renderError('激活失败：请在扩展管理中刷新插件，或在商品页刷新后再试');
                }
            } else {
                renderError('连接异常: ' + errorMsg);
            }
        }
    } catch (error) {
        renderError('初始化失败: ' + error.message);
    }
}

// 辅助函数：判断是否为商品详情页
function isProductPage(url) {
    if (!url) return false;
    const lowerUrl = url.toLowerCase();

    // 放宽：识别到平台域名即认为是详情页，避免新版路由被误拦
    if (lowerUrl.includes('amazon.')) return true;
    if (lowerUrl.includes('temu.com')) return true;
    if (lowerUrl.includes('1688.com')) return true;
    if (lowerUrl.includes('yiwugo.com')) return true;
    if (lowerUrl.includes('pinduoduo.com')) return true;

    return false;
}

function handleSuccessfulResponse(response, url) {
    productInfo = response;
    // 确保平台识别路径不区分大小写
    const lowerUrl = url.toLowerCase();
    if (lowerUrl.includes('amazon.')) {
        currentPlatform = 'Amazon';
    } else if (lowerUrl.includes('temu.com')) {
        currentPlatform = 'Temu';
    } else if (lowerUrl.includes('1688.com')) {
        currentPlatform = '1688';
    } else if (lowerUrl.includes('yiwugo.com')) {
        currentPlatform = 'Yiwugo';
    } else if (lowerUrl.includes('pinduoduo.com')) {
        currentPlatform = 'PddPf';
    } else {
        currentPlatform = 'Unknown';
    }

    updatePlatformBadge();
    renderProductInfo();
    renderImages();
    showMainContent();
}

// 动态注入内容脚本
async function injectContentScript(tabId) {
    try {
        if (!chrome.scripting) {
            throw new Error('插件缺少 "scripting" 权限，请在管理页刷新扩展程序');
        }

        await chrome.scripting.executeScript({
            target: { tabId: tabId },
            files: ['content.js']
        });
        console.log('[TemuTools] 脚本注入成功');
        return true;
    } catch (err) {
        console.error('[TemuTools] 脚本注入失败:', err);
        let userMsg = '激活失败';
        if (err.message.includes('scripting')) {
            userMsg = '权限缺失：请在“管理扩展程序”页点击刷新图标以应用更新';
        } else {
            userMsg = '激活失败: ' + err.message;
        }
        renderError(userMsg);
        return false;
    }
}

function showMainContent() {
    if (elements.main) elements.main.classList.remove('hidden');
    if (elements.footer) elements.footer.classList.remove('hidden');
    hideLoading();
}

function hideLoading() {
    if (elements.globalLoading) {
        elements.globalLoading.classList.add('fade-out');
    }
}

function renderError(msg, title = '') {
    // 隐藏中心加载状态，激活提示状态
    if (elements.loadingContent) elements.loadingContent.classList.add('hidden');
    if (elements.errorContent) {
        elements.errorContent.classList.remove('hidden');

        // 动态同步文案到卫星中心枢纽
        if (elements.errorTitle) {
            elements.errorTitle.textContent = title || '请进入商品详情页';
        }
        if (elements.errorMessage) {
            elements.errorMessage.textContent = msg;
        }
    }
    // 隐藏主结果页，确保全屏显示卫星轨道引导
    if (elements.main) elements.main.classList.add('hidden');
    if (elements.footer) elements.footer.classList.add('hidden');
}

async function reloadTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
        chrome.tabs.reload(tab.id, () => {
            // 刷新网页后，等待稍长时间确保页面加载，然后尝试一次自愈
            setTimeout(() => initProductData(), 1500);
        });
    }
}

// Update platform badge display
function updatePlatformBadge() {
    if (elements.platformBadge && elements.platformName) {
        if (currentPlatform !== 'Unknown') {
            elements.platformName.textContent = currentPlatform;
            elements.platformBadge.classList.remove('hidden');
            // 添加平台特定的样式类
            elements.platformBadge.classList.remove('platform-amazon', 'platform-temu', 'platform-1688', 'platform-yiwugo', 'platform-pddpf');
            const platformClass = `platform-${currentPlatform.toLowerCase().replace(/ /g, '-')}`;
            elements.platformBadge.classList.add(platformClass);
        } else {
            elements.platformBadge.classList.add('hidden');
        }
    }
}

// Rendering
function renderProductInfo() {
    if (!productInfo) return;

    if (elements.productTitleInput) {
        elements.productTitleInput.value = productInfo.title || '';
    }
    titleTouched = false; // 新商品默认视为未编辑

    elements.productInfo.innerHTML = `
        <p class="product-title" title="${productInfo.title}">${productInfo.title || '未命名商品'}</p>
        <div class="product-url-row">
            <p class="product-url" title="${productInfo.url}">${productInfo.url}</p>
            <div class="product-actions">
                <button id="copyLinkBtn" class="icon-btn-small" title="复制链接">🔗</button>
                <button id="saveTitleBtn" class="icon-btn-small" title="复制标题">📋</button>
            </div>
        </div>
    `;

    // 重新绑定事件监听器 (因为 innerHTML 替换了元素)
    const copyLinkBtn = document.getElementById('copyLinkBtn');
    const saveTitleBtn = document.getElementById('saveTitleBtn');

    if (copyLinkBtn) {
        copyLinkBtn.addEventListener('click', () => {
            if (productInfo?.url) {
                navigator.clipboard.writeText(productInfo.url);
                showStatus('链接已复制', 'success');
            }
        });
    }

    if (saveTitleBtn) {
        saveTitleBtn.addEventListener('click', copyTitleToClipboard);
    }
}

function renderImages() {
    elements.imageList.innerHTML = '';

    if (!productInfo.images || productInfo.images.length === 0) {
        elements.imageList.innerHTML = '<div class="empty-state">未找到图片</div>';
        return;
    }

    // 使用带元数据的图片列表
    const imagesWithMeta = productInfo.imagesWithMeta || productInfo.images.map(url => ({ url, isDuplicate: false }));
    elements.imageCount.textContent = imagesWithMeta.length;

    imagesWithMeta.forEach((imageData, index) => {
        const url = typeof imageData === 'string' ? imageData : imageData.url;
        const isDuplicate = imageData.isDuplicate || false;

        // 非重复图片默认选中
        if (!isDuplicate) {
            selectedImages.add(index);
        }

        const div = document.createElement('div');
        div.className = isDuplicate ? 'image-item image-duplicate' : 'image-item';
        div.dataset.imageSrc = url;
        div.dataset.isDuplicate = isDuplicate;

        div.innerHTML = `
            <img src="${url}" loading="lazy" ${isDuplicate ? 'style="opacity: 0.4"' : ''}>
            <input type="checkbox" ${isDuplicate ? 'disabled' : 'checked'} data-index="${index}">
            ${isDuplicate ? '<span class="duplicate-badge">重复</span>' : ''}
        `;

        // 重复图片不允许点击选择
        if (!isDuplicate) {
            div.addEventListener('click', (e) => {
                if (e.target.tagName !== 'INPUT') {
                    const checkbox = div.querySelector('input');
                    checkbox.checked = !checkbox.checked;
                    toggleSelection(index, checkbox.checked);
                }
            });

            div.querySelector('input').addEventListener('change', (e) => {
                toggleSelection(index, e.target.checked);
            });

            // 为每个 item 添加 mouseenter
            div.addEventListener('mouseenter', (e) => {
                if (e.target === div || e.target.closest('.image-item') === div) {
                    startPreviewTimer(url, e);
                }
            });
        } else {
            // 重复图片添加提示
            div.title = '此图片与前面的图片重复，无法选择';
            div.style.cursor = 'not-allowed';
        }

        elements.imageList.appendChild(div);
    });

    // 只在鼠标离开整个图片列表区域时隐藏预览
    elements.imageList.addEventListener('mouseleave', () => {
        stopPreview();
    });

    updateActionButtons();
}


// Event Handlers
function setupEventListeners() {
    elements.folderName.addEventListener('input', saveSettings);
    if (elements.filenameTemplate) {
        elements.filenameTemplate.addEventListener('input', saveSettings);
    }
    if (elements.saveAsToggle) {
        elements.saveAsToggle.addEventListener('change', (e) => {
            chrome.storage.local.set({ saveAsEnabled: e.target.checked });
        });
    }
    if (elements.showIndividualDownload) {
        elements.showIndividualDownload.addEventListener('change', (e) => {
            const showIndividual = e.target.checked;
            chrome.storage.local.set({ showIndividualDownload: showIndividual });
            // 立即更新按钮显示状态
            if (elements.downloadBtn) {
                elements.downloadBtn.style.display = showIndividual ? 'flex' : 'none';
            }
        });
    }
    if (elements.workbenchEndpoint) {
        elements.workbenchEndpoint.addEventListener('input', saveSettings);
        elements.workbenchEndpoint.addEventListener('change', (e) => {
            fetchProductTypes(e.target.value);
        });
    }
    if (elements.workbenchToken) {
        elements.workbenchToken.addEventListener('input', saveSettings);
    }
    if (elements.productTypeSelect) {
        elements.productTypeSelect.addEventListener('change', (e) => {
            selectedProductType = e.target.value;
            chrome.storage.local.set({ productType: selectedProductType });
            typeTouched = true;
        });
    }
    if (elements.productTitleInput) {
        elements.productTitleInput.addEventListener('input', () => {
            titleTouched = true;
        });
    }
    if (elements.checkWorkbenchBtn) {
        elements.checkWorkbenchBtn.addEventListener('click', checkWorkbenchHealth);
    }
    if (elements.retryHealthBtn) {
        elements.retryHealthBtn.addEventListener('click', () => checkWorkbenchHealth());
    }
    if (elements.applyDefaultEndpoint) {
        elements.applyDefaultEndpoint.addEventListener('click', () => {
            if (elements.workbenchEndpoint) {
                elements.workbenchEndpoint.value = DEFAULT_ENDPOINT;
                saveSettings();
                checkWorkbenchHealth();
            }
        });
    }
    if (elements.applyDefaultToken) {
        elements.applyDefaultToken.addEventListener('click', () => {
            if (elements.workbenchToken) {
                elements.workbenchToken.value = DEFAULT_TOKEN;
                saveSettings();
                showStatus('已使用默认 Token', 'info');
            }
        });
    }
    if (elements.openWorkbenchBtn) {
        elements.openWorkbenchBtn.addEventListener('click', () => {
            try {
                window.open('temuworkbench://open', '_self');
                showStatus('正在尝试启动 Workbench...', 'info');
            } catch (e) {
                showStatus('无法唤起 Workbench，请手动启动后重试', 'error');
            }
        });
    }

    elements.selectAll.addEventListener('change', (e) => {
        const checkboxes = elements.imageList.querySelectorAll('input[type="checkbox"]');
        checkboxes.forEach(cb => {
            cb.checked = e.target.checked;
            const index = parseInt(cb.dataset.index);
            if (e.target.checked) selectedImages.add(index);
            else selectedImages.delete(index);
        });
        updateActionButtons();
    });

    elements.downloadBtn.addEventListener('click', downloadIndividual);
    elements.packBtn.addEventListener('click', downloadPacked);
    if (elements.sendWorkbenchBtn) {
        elements.sendWorkbenchBtn.addEventListener('click', sendToWorkbench);
    }

    // 绑定全屏错误页按钮
    if (elements.reloadTabBtn) elements.reloadTabBtn.addEventListener('click', reloadTab);
    if (elements.retryPopupBtn) elements.retryPopupBtn.addEventListener('click', initProductData);

    if (elements.infoBtn) {
        elements.infoBtn.addEventListener('click', toggleInfo);
    }
    if (elements.closeInfoBtn) {
        elements.closeInfoBtn.addEventListener('click', toggleInfo);
    }
    if (elements.infoPanel) {
        elements.infoPanel.addEventListener('click', (e) => {
            if (e.target === elements.infoPanel) {
                toggleInfo();
            }
        });
    }

    if (elements.settingsBtn) {
        elements.settingsBtn.addEventListener('click', toggleSettings);
    }
    if (elements.closeSettingsBtn) {
        elements.closeSettingsBtn.addEventListener('click', toggleSettings);
    }
    if (elements.settingsPanel) {
        elements.settingsPanel.addEventListener('click', (e) => {
            if (e.target === elements.settingsPanel) {
                toggleSettings();
            }
        });
    }
}

function toggleSettings() {
    if (elements.settingsPanel) {
        elements.settingsPanel.classList.toggle('hidden');
    }
}

function toggleInfo() {
    if (elements.infoPanel) {
        elements.infoPanel.classList.toggle('hidden');
    }
}

function toggleSelection(index, isSelected) {
    if (isSelected) selectedImages.add(index);
    else selectedImages.delete(index);
    updateActionButtons();

    // Update Select All state
    elements.selectAll.checked = selectedImages.size === productInfo.images.length;
}

function updateActionButtons() {
    const count = selectedImages.size;
    elements.selectedCount.textContent = count;
    elements.downloadBtn.disabled = count === 0;
    elements.packBtn.disabled = count === 0;
    if (elements.sendWorkbenchBtn) {
        elements.sendWorkbenchBtn.disabled = count === 0;
    }
}

function showStatus(msg, type = 'info') {
    const toast = elements.status;
    toast.textContent = msg;
    toast.classList.remove('hidden');

    // 根据类型设置背景色
    if (type === 'error') {
        toast.style.background = 'rgba(220, 38, 38, 0.9)';
    } else if (type === 'success') {
        toast.style.background = 'rgba(34, 197, 94, 0.9)';
    } else {
        toast.style.background = 'rgba(0, 0, 0, 0.85)';
    }

    setTimeout(() => {
        toast.classList.add('hidden');
        toast.textContent = '';
    }, 3000);
}

function startPreviewTimer(src, event) {
    // 如果是同一张图片，什么都不做（位置也不更新）
    if (currentPreviewSrc === src) {
        return;
    }

    // 如果预览已经显示，直接切换图片并更新位置（无需等待）
    if (isPreviewVisible) {
        previewOverlay.img.src = src;
        currentPreviewSrc = src;
        positionPreview(event);
        return;
    }

    // 首次显示预览，需要等待延迟
    if (previewTimer) {
        clearTimeout(previewTimer);
    }

    currentPreviewSrc = src;
    previewTimer = setTimeout(() => {
        previewOverlay.img.src = src;
        previewOverlay.wrapper.classList.remove('hidden');
        isPreviewVisible = true;
        positionPreview(event);
    }, 500);
}

function positionPreview(event) {
    const offset = 16;
    const wrapper = previewOverlay.wrapper;
    const width = wrapper.offsetWidth || 200;
    const height = wrapper.offsetHeight || 200;
    let x = event.clientX + offset;
    let y = event.clientY + offset;

    if (x + width > window.innerWidth) x = window.innerWidth - width - offset;
    if (y + height > window.innerHeight) y = window.innerHeight - height - offset;

    wrapper.style.left = `${x}px`;
    wrapper.style.top = `${y}px`;
}

function stopPreview() {
    if (previewTimer) {
        clearTimeout(previewTimer);
        previewTimer = null;
    }
    previewOverlay.wrapper.classList.add('hidden');
    isPreviewVisible = false;
    currentPreviewSrc = null;
}

// Download Logic
async function downloadIndividual() {
    if (selectedImages.size === 0) return;

    const { folder, template } = saveSettings();
    const safeTitle = (productInfo.title || 'product').replace(/[<>:"/\\|?*]/g, '_').substring(0, 30);
    const productId = ''; // TODO: Extract ID if available
    const saveAs = elements.saveAsToggle ? elements.saveAsToggle.checked : false;
    const imagesWithMeta = productInfo.imagesWithMeta || productInfo.images.map(url => ({ url, isDuplicate: false }));
    let count = 0;
    let skipped = 0;

    elements.downloadBtn.disabled = true;
    showStatus('开始下载...');

    for (const index of selectedImages) {
        const imageData = imagesWithMeta[index];

        // 跳过重复图片
        if (imageData && imageData.isDuplicate) {
            skipped++;
            continue;
        }

        const url = typeof imageData === 'string' ? imageData : (imageData.url || productInfo.images[index]);
        const ext = url.split('.').pop().split(/[?#]/)[0] || 'jpg';

        const baseName = formatFilename(template, index, safeTitle, productId);
        const filename = `${folder}/${baseName}.${ext}`;

        try {
            await chrome.downloads.download({
                url: url,
                filename: filename,
                conflictAction: 'uniquify',
                saveAs
            });
            count++;
        } catch (e) {
            console.error(e);
        }
    }

    elements.downloadBtn.disabled = false;
    const message = skipped > 0 ? `已发送 ${count} 个下载任务 (跳过 ${skipped} 个重复)` : `已发送 ${count} 个下载任务`;
    showStatus(message, 'success');
}

async function downloadPacked() {
    if (selectedImages.size === 0) return;

    const { folder, template } = saveSettings(); // Use folder name for zip name
    const safeTitle = (productInfo.title || 'product').replace(/[<>:"/\\|?*]/g, '_').substring(0, 30);
    const productId = ''; // TODO: Extract ID if available
    const saveAs = elements.saveAsToggle ? elements.saveAsToggle.checked : false;
    const imagesWithMeta = productInfo.imagesWithMeta || productInfo.images.map(url => ({ url, isDuplicate: false }));

    elements.packBtn.disabled = true;
    elements.packBtn.innerHTML = '<span class="loading-spinner" style="width:12px;height:12px;border-width:2px;margin:0"></span> 打包中...';
    showStatus('正在打包图片...');

    try {
        const zip = new JSZip();
        // 使用平台前缀
        const platformPrefix = currentPlatform !== 'Unknown' ? `${currentPlatform}_` : '';
        const imgFolder = zip.folder(`${platformPrefix}${safeTitle}`);
        let skipped = 0;

        const promises = Array.from(selectedImages).map(async (index) => {
            const imageData = imagesWithMeta[index];

            // 跳过重复图片
            if (imageData && imageData.isDuplicate) {
                skipped++;
                return;
            }

            const url = typeof imageData === 'string' ? imageData : (imageData.url || productInfo.images[index]);
            try {
                const response = await fetch(url);
                const blob = await response.blob();
                const ext = blob.type.split('/')[1] || 'jpg';

                const baseName = formatFilename(template, index, safeTitle, productId);
                // 文件名也添加平台前缀
                imgFolder.file(`${platformPrefix}${baseName}.${ext}`, blob);
            } catch (e) {
                console.error(`Failed to fetch ${url}`, e);
            }
        });

        await Promise.all(promises);

        // 写入商品信息文件，方便回溯（也添加平台前缀）
        imgFolder.file(`${platformPrefix}${safeTitle}_info.txt`, buildProductInfoText());

        const content = await zip.generateAsync({ type: "blob" });
        const url = URL.createObjectURL(content);

        // 压缩包文件名使用平台前缀
        const zipName = `${folder ? folder + '/' : ''}${platformPrefix}${safeTitle}.zip`;

        await chrome.downloads.download({
            url: url,
            filename: zipName,
            saveAs
        });

        const message = skipped > 0 ? `打包下载成功 (跳过 ${skipped} 个重复)` : '打包下载成功';
        showStatus(message, 'success');
        setTimeout(() => URL.revokeObjectURL(url), 10000);

    } catch (e) {
        console.error(e);
        showStatus('打包失败: ' + e.message, 'error');
    } finally {
        elements.packBtn.disabled = false;
        elements.packBtn.innerHTML = `<span class="icon" aria-hidden="true">${ICON_ZIP_SVG}</span> 打包下载 (ZIP)`;
    }
}

function updateConnectionHint(ok) {
    const hint = elements.connectionHint;
    if (!hint) return;
    if (ok) {
        hint.classList.add('ok');
        hint.querySelector('.hint-title').textContent = '已连接 Workbench';
        const hintText = hint.querySelector('.hint');
        if (hintText) hintText.textContent = '可以直接发送，关闭窗口后后台会继续下载。';
    } else {
        hint.classList.remove('ok');
        hint.querySelector('.hint-title').textContent = '未连接 Workbench';
        const hintText = hint.querySelector('.hint');
        if (hintText) hintText.textContent = '请启动 Workbench 并打开工作区，使用默认地址/Token 后重试。';
    }
}

function deriveProductId(url = '', title = '') {
    const lower = url.toLowerCase();
    // Temu: goods_id 或 g- 标识
    const goodsIdMatch = lower.match(/goods[_-]?id=(\d+)/);
    if (goodsIdMatch && goodsIdMatch[1]) return `temu_${goodsIdMatch[1]}`;
    const gMatch = lower.match(/\bg-([a-z0-9]+)/);
    if (gMatch && gMatch[1]) return `temu_${gMatch[1]}`;
    // Amazon: dp 或 gp/product
    const amazonMatch = lower.match(new RegExp('\\/dp\\/([a-z0-9]{8,12})'));
    if (amazonMatch && amazonMatch[1]) return `amazon_${amazonMatch[1]}`;
    const gpMatch = lower.match(new RegExp('\\/gp\\/product\\/([a-z0-9]{8,12})'));
    if (gpMatch && gpMatch[1]) return `amazon_${gpMatch[1]}`;
    // fallback: url hash
    const hash = simpleHash(url || title || Date.now().toString());
    return `item_${hash}`;
}

function simpleHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash).toString(36);
}

function getExtFromUrl(url = '') {
    try {
        const obj = new URL(url);
        const ext = obj.pathname.split('.').pop();
        if (ext && ext.length <= 5 && /^[a-z0-9]+$/i.test(ext)) {
            return '.' + ext.toLowerCase();
        }
    } catch (e) {
        // ignore
    }
    return '.jpg';
}

async function checkWorkbenchHealth(silent = false) {
    const { workbenchEndpoint } = saveSettings();
    const endpoint = (workbenchEndpoint || DEFAULT_ENDPOINT).replace(/\/$/, '');
    const statusEl = elements.workbenchStatus;
    const btn = elements.checkWorkbenchBtn;

    if (btn) btn.disabled = true;
    if (statusEl && !silent) {
        statusEl.textContent = '检测中...';
        statusEl.style.color = '#999';
    }

    try {
        const resp = await fetch(`${endpoint}/health`, { cache: 'no-store' });
        const ok = resp.ok;
        if (statusEl && !silent) {
            statusEl.textContent = ok ? '正常' : '异常';
            statusEl.style.color = ok ? '#52c41a' : '#ff4d4f';
        }
        updateConnectionHint(ok);
        return resp.ok;
    } catch (e) {
        if (statusEl && !silent) {
            statusEl.textContent = '不可达';
            statusEl.style.color = '#ff4d4f';
        }
        updateConnectionHint(false);
        return false;
    } finally {
    if (btn) btn.disabled = false;
  }
}

async function fetchProductTypes(endpointInput) {
    const endpoint = (endpointInput || elements.workbenchEndpoint?.value || 'http://127.0.0.1:17890').replace(/\/$/, '');
    try {
        const resp = await fetch(`${endpoint}/api/meta/product-types`, { cache: 'no-store' });
        if (resp.ok) {
            const data = await resp.json();
            const list = Array.isArray(data?.types) ? data.types : [];
            applyProductTypes(list);
            return;
        }
    } catch (e) {
        console.warn('[TemuTools] 获取产品类型失败，使用默认值', e);
    }
    applyProductTypes(defaultProductTypes);
}

function applyProductTypes(types = []) {
    productTypes = Array.isArray(types) && types.length > 0 ? types : defaultProductTypes;
    const select = elements.productTypeSelect;
    if (!select) return;
    select.innerHTML = '';
    productTypes.forEach(t => {
        if (!t?.code) return;
        const opt = document.createElement('option');
        opt.value = t.code;
        opt.textContent = t.name ? `${t.code} - ${t.name}` : t.code;
        select.appendChild(opt);
    });
    const target = (selectedProductType && productTypes.some(t => t.code === selectedProductType))
        ? selectedProductType
        : (productTypes[0]?.code || '');
    if (target) {
        select.value = target;
        selectedProductType = target;
        chrome.storage.local.set({ productType: selectedProductType });
    }
    typeTouched = false; // 下拉刷新后需要用户确认或二次确认
}

async function sendToWorkbench() {
    if (!productInfo) {
        showStatus('未获取商品信息', 'error');
        return;
    }
    const selected = Array.from(selectedImages);
    if (selected.length === 0) {
        showStatus('请先勾选需要下载的图片', 'error');
        return;
    }

    const { workbenchEndpoint, workbenchToken } = saveSettings();
    // 安全去尾斜杠（无需正则 flags）
    const endpoint = (workbenchEndpoint || 'http://127.0.0.1:17890').replace(/\/$/, '');
    const productType = (elements.productTypeSelect?.value || '').trim();
    let customTitle = (elements.productTitleInput?.value || '').trim();

    if (!productType) {
        showStatus('请选择产品类型', 'error');
        return;
    }
    if (!customTitle) {
        showStatus('请填写标题', 'error');
        return;
    }

    // 下载标题用于 Workbench 产品树展示：超过 15 字强制弹窗编辑
    if (customTitle.length > 15) {
        const edited = await promptShortTitleForWorkbench(customTitle, productInfo?.title || '');
        if (!edited) {
            showStatus('已取消提交', 'info');
            return;
        }
        customTitle = edited;
        if (elements.productTitleInput) {
            elements.productTitleInput.value = customTitle;
        }
    }

    const imagesWithMeta = productInfo.imagesWithMeta || productInfo.images.map(url => ({ url, isDuplicate: false }));
    const assets = selected
        .map((index) => {
            const data = imagesWithMeta[index];
            const url = typeof data === 'string' ? data : (data?.url || productInfo.images[index]);
            return { url };
        })
        .filter(item => !!item.url && /^https?:/i.test(item.url))
        .map((item, i) => {
            const ext = getExtFromUrl(item.url);
            const base = `img_${String(i + 1).padStart(2, '0')}`;
            return { url: item.url, filename: `${base}${ext}` };
        });

    if (assets.length === 0) {
        showStatus('没有可下载的图片，请重新选择', 'error');
        return;
    }

    const payload = {
        platform: currentPlatform.toLowerCase(),
        productId: deriveProductId(productInfo.url, productInfo.title),
        productType,
        title: customTitle, // 兼容旧版本 Workbench
        shortTitle: customTitle,
        fullTitle: (productInfo?.title || customTitle || '').trim(),
        sourceUrl: productInfo.url || '',
        assets
    };

    if (elements.sendWorkbenchBtn) {
        elements.sendWorkbenchBtn.disabled = true;
        elements.sendWorkbenchBtn.innerHTML = '<span class="loading-spinner" style="width:12px;height:12px;border-width:2px;margin:0"></span> 提交中...';
    }

    chrome.runtime.sendMessage({
        type: 'WORKBENCH_IMPORT_PRODUCT',
        endpoint,
        token: workbenchToken || DEFAULT_TOKEN,
        payload
    }, (response) => {
        // 若后台未注册/脚本异常，会触发 lastError；此时保留弹窗并提示用户
        if (chrome.runtime.lastError) {
            console.error('[TemuTools] sendToWorkbench runtime error:', chrome.runtime.lastError);
            showStatus('提交失败: ' + chrome.runtime.lastError.message, 'error');
            if (elements.sendWorkbenchBtn) {
                elements.sendWorkbenchBtn.disabled = false;
                elements.sendWorkbenchBtn.innerHTML = `<span class="icon" aria-hidden="true">${ICON_DOWNLOAD_SVG}</span> 下载到工作台`;
            }
            return;
        }

        if (response && response.ok === false) {
            const msg = response.error || '未知错误';
            showStatus('提交失败: ' + msg, 'error');
            if (elements.sendWorkbenchBtn) {
                elements.sendWorkbenchBtn.disabled = false;
                elements.sendWorkbenchBtn.innerHTML = `<span class="icon" aria-hidden="true">${ICON_DOWNLOAD_SVG}</span> 下载到工作台`;
            }
            return;
        }

        // 已成功提交到 Workbench：下载完成后由 Workbench 侧发系统通知
        window.close();
    });
}

function promptShortTitleForWorkbench(initialShortTitle, fullTitle) {
    return new Promise((resolve) => {
        const modal = elements.titleEditModal;
        const input = elements.titleEditInput;
        const count = elements.titleEditCount;
        const original = elements.titleEditOriginalTitle;
        const btnCancel = elements.titleEditCancel;
        const btnConfirm = elements.titleEditConfirm;

        if (!modal || !input || !count || !btnCancel || !btnConfirm) {
            resolve(null);
            return;
        }

        let closed = false;
        const close = (result) => {
            if (closed) return;
            closed = true;
            modal.classList.add('hidden');
            cleanup();
            resolve(result);
        };

        const updateCount = () => {
            const v = String(input.value || '').trim();
            count.textContent = `${v.length}/15`;
            count.style.color = v.length >= 15 ? '#ff4d4f' : '#999';
            input.style.borderColor = '';
        };

        const confirm = () => {
            const v = String(input.value || '').trim();
            if (!v) {
                input.style.borderColor = '#ff4d4f';
                count.style.color = '#ff4d4f';
                input.focus();
                return;
            }
            close(v);
        };

        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                close(null);
                return;
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                confirm();
            }
        };

        const onOverlayMouseDown = (e) => {
            if (e.target === modal) close(null);
        };

        const cleanup = () => {
            input.removeEventListener('input', updateCount);
            btnCancel.removeEventListener('click', onCancel);
            btnConfirm.removeEventListener('click', onConfirm);
            modal.removeEventListener('mousedown', onOverlayMouseDown);
            document.removeEventListener('keydown', onKeyDown);
        };

        const onCancel = () => close(null);
        const onConfirm = () => confirm();

        input.value = String(initialShortTitle || '').trim().slice(0, 15);
        if (original) original.textContent = String(fullTitle || '').trim() || '-';
        updateCount();

        modal.classList.remove('hidden');
        setTimeout(() => input.focus(), 0);

        input.addEventListener('input', updateCount);
        btnCancel.addEventListener('click', onCancel);
        btnConfirm.addEventListener('click', onConfirm);
        modal.addEventListener('mousedown', onOverlayMouseDown);
        document.addEventListener('keydown', onKeyDown);
    });
}

async function copyTitleToClipboard() {
    if (!productInfo?.title) {
        showStatus('未找到商品标题', 'error');
        return;
    }

    try {
        await navigator.clipboard.writeText(productInfo.title);
        showStatus('标题已复制', 'success');
    } catch (err) {
        // fallback
        const textarea = document.createElement('textarea');
        textarea.value = productInfo.title;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        try {
            document.execCommand('copy');
            showStatus('标题已复制', 'success');
        } catch (error) {
            showStatus('复制失败，请手动复制', 'error');
        } finally {
            document.body.removeChild(textarea);
        }
    }
}

function buildProductInfoText() {
    const title = productInfo?.title || '未命名商品';
    const url = productInfo?.url || '未知链接';
    const timestamp = new Date().toLocaleString();
    return `标题: \n${title}\n链接: ${url}\n导出时间: ${timestamp}`;
}
