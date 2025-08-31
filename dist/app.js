// Tauri API 引用 (v1)
let invoke, listen;

// 初始化 Tauri API
async function initTauriAPI() {
    let attempts = 0;
    const maxAttempts = 50;

    while (attempts < maxAttempts) {
        if (window.__TAURI__ && window.__TAURI__.tauri && window.__TAURI__.tauri.invoke) {
            invoke = window.__TAURI__.tauri.invoke;
            console.log('Tauri core API 已加载');
            break;
        }
        attempts++;
        await new Promise(resolve => setTimeout(resolve, 100));
    }

    if (window.__TAURI__ && window.__TAURI__.event) {
        listen = window.__TAURI__.event.listen;
        console.log('Tauri event API 已加载');
    }

    if (!invoke) {
        console.error('Tauri API 加载失败，尝试次数:', attempts);
    }
}

class DeskNestApp {
    constructor() {
        this.config = null;
        this.currentCategory = 'default';
        this.isEditMode = false;
        this.isInitialized = false; // 添加初始化标记
        this.selectedColor = '#3498db';
        this.isLocked = false; // 添加锁定状态
        this.init();
    }

    async init() {
        // 快速初始化，减少日志输出

        // 初始化 Tauri API
        await initTauriAPI();

        await this.loadConfig();
        this.setupEventListeners();
        this.renderCategories();
        this.renderGrid();
        this.detectWindowType();
    }



    detectWindowType() {
        // 根据 URL 判断窗口类型
        const isArrowWindow = window.location.pathname.includes('arrow.html');

        if (isArrowWindow) {
            // 箭头窗口 - 隐藏主界面元素
            const mainWindow = document.getElementById('main-window');
            const arrowWindow = document.getElementById('arrow-window');
            if (mainWindow) mainWindow.style.display = 'none';
            if (arrowWindow) arrowWindow.style.display = 'flex';
        } else {
            // 主窗口 - 隐藏箭头元素
            const arrowWindow = document.getElementById('arrow-window');
            const mainWindow = document.getElementById('main-window');
            if (arrowWindow) arrowWindow.style.display = 'none';
            if (mainWindow) mainWindow.style.display = 'block';
            this.setupMainWindowEvents();
        }
    }

    setupArrowEvents() {
        const arrowWindow = document.getElementById('arrow-window');

        arrowWindow.addEventListener('mouseenter', async () => {
            // 快速响应，不等待结果
            invoke('show_main_window').catch(() => {});
        });
    }

    setupMainWindowEvents() {
        const mainWindow = document.getElementById('main-window');
        let hideTimeout;
        let isDialogOpen = false;

        // 监听对话框状态
        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.target.classList.contains('dialog')) {
                    isDialogOpen = !mutation.target.classList.contains('hidden');
                }
            });
        });

        const dialogs = document.querySelectorAll('.dialog');
        dialogs.forEach(dialog => {
            observer.observe(dialog, { attributes: true, attributeFilter: ['class'] });
        });

        // 原有的 mouseenter 处理保持简单
        mainWindow.addEventListener('mouseenter', () => {
            if (hideTimeout) {
                clearTimeout(hideTimeout);
                hideTimeout = null;
            }
        });

        // 使用 pointer events 获得更精确的检测
        let isMouseInside = true;

        // 使用 pointerenter/pointerleave 替代 mouseenter/mouseleave
        mainWindow.addEventListener('pointerenter', () => {
            isMouseInside = true;
            if (hideTimeout) {
                clearTimeout(hideTimeout);
                hideTimeout = null;
            }
        });

        mainWindow.addEventListener('pointerleave', () => {
            isMouseInside = false;

            // 如果有活动的覆盖层（菜单、对话框等），不自动隐藏
            if (isDialogOpen || this.hasActiveOverlay()) {
                return;
            }

            // 立即隐藏，无延迟
            invoke('hide_main_window').catch(() => {});
        });

        // 备用检测：使用全局鼠标监听作为补充
        document.addEventListener('mousemove', (e) => {
            if (!mainWindow || isDialogOpen) return;

            // 检查是否有活动的覆盖层
            if (this.hasActiveOverlay()) return;

            const rect = mainWindow.getBoundingClientRect();
            const mouseInWindow = (
                e.clientX >= rect.left &&
                e.clientX <= rect.right &&
                e.clientY >= rect.top &&
                e.clientY <= rect.bottom
            );

            // 只在状态不一致时进行处理
            if (!mouseInWindow && isMouseInside) {
                isMouseInside = false;
                // 立即隐藏
                invoke('hide_main_window').catch(() => {});
            } else if (mouseInWindow && !isMouseInside) {
                isMouseInside = true;
            }
        });

        // 添加键盘快捷键支持
        document.addEventListener('keydown', async (e) => {
            if (e.key === 'Escape') {
                // ESC键处理：如果锁定则解锁，否则隐藏窗口
                if (this.isLocked) {
                    this.toggleLock(); // 解锁
                } else if (!isDialogOpen) {
                    try {
                        await invoke('hide_main_window');
                    } catch (error) {
                        console.error('隐藏主窗口失败:', error);
                    }
                }
            }
        });

        // 监听屏幕分辨率变化，重新定位箭头
        window.addEventListener('resize', async () => {
            try {
                await invoke('reposition_arrow');
                console.log('箭头位置已重新调整');
            } catch (error) {
                console.error('重新定位箭头失败:', error);
            }
        });
    }

    async loadConfig() {
        try {
            this.config = await invoke('get_config');
            // 从配置中恢复当前分类
            if (this.config.current_category) {
                // 验证分类是否存在
                const categoryExists = this.config.categories.some(cat => cat.id === this.config.current_category);
                if (categoryExists) {
                    this.currentCategory = this.config.current_category;
                } else {
                    // 如果分类不存在，回退到默认分类
                    this.currentCategory = 'default';
                    this.config.current_category = 'default';
                }
            }
        } catch (error) {
            console.error('加载配置失败:', error);
            // 使用默认配置
            this.config = {
                categories: [{ id: 'default', name: '默认分类', color: '#3498db' }],
                shortcuts: [],
                grid_size: [2, 10], // 每行2个，增加行数以保持容量
                window_settings: {
                    arrow_position: [1890, 300],
                    main_window_width: 800,
                    auto_hide_delay: 2000
                },
                current_category: 'default'
            };
        }
    }

    async saveConfig() {
        try {
            await invoke('save_config', { config: this.config });
            console.log('配置保存成功');
        } catch (error) {
            console.error('保存配置失败:', error);
            // 创建一个带有特定标识的错误，便于全局错误处理器识别
            const saveError = new Error(`保存配置失败: ${error.message || error}`);
            saveError.isHandled = true; // 标记为已处理的错误
            throw saveError;
        }
    }

    setupEventListeners() {
        // 添加分类按钮
        document.getElementById('add-category-btn').addEventListener('click', () => {
            this.showCategoryDialog();
        });

        // 编辑分类按钮
        document.getElementById('edit-category-btn').addEventListener('click', () => {
            this.toggleEditMode();
        });

        // 锁定按钮
        document.getElementById('lock-btn').addEventListener('click', () => {
            this.toggleLock();
        });

        // 添加快捷方式对话框事件
        document.getElementById('browse-file-btn').addEventListener('click', () => {
            this.browseForFile();
        });

        document.getElementById('browse-folder-btn').addEventListener('click', () => {
            this.browseForFolder();
        });

        document.getElementById('cancel-shortcut-btn').addEventListener('click', () => {
            this.hideShortcutDialog();
        });

        document.getElementById('confirm-shortcut-btn').addEventListener('click', () => {
            this.confirmAddShortcut();
        });

        document.getElementById('close-shortcut-dialog').addEventListener('click', () => {
            this.hideShortcutDialog();
        });

        // 分类对话框按钮
        document.getElementById('cancel-category-btn').addEventListener('click', () => {
            this.hideCategoryDialog();
        });

        document.getElementById('confirm-category-btn').addEventListener('click', () => {
            this.addCategory();
        });

        // 颜色选择
        document.querySelectorAll('.color-option').forEach(option => {
            option.addEventListener('click', (e) => {
                document.querySelectorAll('.color-option').forEach(opt => opt.classList.remove('selected'));
                e.target.classList.add('selected');
                this.selectedColor = e.target.dataset.color;
            });
        });

        // 拖拽事件
        this.setupDragAndDrop();
    }

    setupDragAndDrop() {
        const gridContainer = document.getElementById('grid-container');

        // 拖拽进入网格区域
        gridContainer.addEventListener('dragenter', (e) => {
            e.preventDefault();
            gridContainer.classList.add('drag-over');
        });

        // 拖拽在网格区域内移动
        gridContainer.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';

            // 高亮目标网格项
            const target = this.getGridItemFromPoint(e.clientX, e.clientY);
            document.querySelectorAll('.grid-item').forEach(item => {
                item.classList.remove('drag-target');
            });
            if (target && !target.classList.contains('occupied')) {
                target.classList.add('drag-target');
            }
        });

        // 拖拽离开网格区域
        gridContainer.addEventListener('dragleave', (e) => {
            if (!gridContainer.contains(e.relatedTarget)) {
                gridContainer.classList.remove('drag-over');
                document.querySelectorAll('.grid-item').forEach(item => {
                    item.classList.remove('drag-target');
                });
            }
        });

        // 放置文件
        gridContainer.addEventListener('drop', async (e) => {
            e.preventDefault();
            gridContainer.classList.remove('drag-over');
            document.querySelectorAll('.grid-item').forEach(item => {
                item.classList.remove('drag-target');
            });

            console.log('拖拽事件触发:', e.dataTransfer);

            // 处理文件拖拽
            const files = Array.from(e.dataTransfer.files);
            console.log('拖拽的文件:', files);

            if (files.length > 0) {
                const target = this.getGridItemFromPoint(e.clientX, e.clientY);
                console.log('目标网格:', target);

                if (target && !target.classList.contains('occupied')) {
                    const position = this.getPositionFromGridItem(target);
                    console.log('目标位置:', position);

                    for (let i = 0; i < files.length; i++) {
                        const file = files[i];
                        console.log('处理文件:', file);

                        const adjustedPosition = [
                            position[0] + (i % 2), // 每行2列，依次填充
                            position[1] + Math.floor(i / 2)
                        ];

                        // 确保位置在网格范围内
                        if (adjustedPosition[0] < this.config.grid_size[0] &&
                            adjustedPosition[1] < this.config.grid_size[1]) {

                            // 获取文件路径 - 在 Tauri 中需要特殊处理
                            let filePath = file.path || file.webkitRelativePath || file.name;

                            // 如果是 Tauri 环境，尝试获取真实路径
                            if (window.__TAURI__) {
                                try {
                                    // 在 Tauri 中，我们需要通过其他方式获取文件路径
                                    // 暂时使用文件名，用户可以通过对话框修改路径
                                    filePath = file.name;
                                    console.log('Tauri 环境，使用文件名:', filePath);
                                } catch (error) {
                                    console.error('获取文件路径失败:', error);
                                }
                            }

                            try {
                                await this.addShortcut(filePath, file.name, adjustedPosition);
                                this.showNotification(`已添加: ${file.name}`, 'success');
                            } catch (error) {
                                console.error('添加快捷方式失败:', error);
                                this.showNotification(`添加 ${file.name} 失败`, 'error');
                            }
                        }
                    }
                } else {
                    this.showNotification('请拖拽到空的网格位置', 'error');
                }
            } else {
                // 处理文本拖拽（可能是文件路径）
                const text = e.dataTransfer.getData('text/plain');
                console.log('拖拽的文本:', text);

                if (text) {
                    const target = this.getGridItemFromPoint(e.clientX, e.clientY);
                    if (target && !target.classList.contains('occupied')) {
                        const position = this.getPositionFromGridItem(target);
                        const fileName = text.split(/[/\\]/).pop();
                        const nameWithoutExt = fileName.replace(/\.[^/.]+$/, "");

                        try {
                            await this.addShortcut(text, nameWithoutExt, position);
                            this.showNotification(`已添加: ${nameWithoutExt}`, 'success');
                        } catch (error) {
                            console.error('添加快捷方式失败:', error);
                            this.showNotification('添加快捷方式失败', 'error');
                        }
                    }
                }
            }
        });

        // 拖拽离开网格区域
        gridContainer.addEventListener('dragleave', (e) => {
            // 检查是否真的离开了容器
            if (!gridContainer.contains(e.relatedTarget)) {
                gridContainer.classList.remove('drag-over');
                document.querySelectorAll('.grid-item').forEach(item => {
                    item.classList.remove('drag-target');
                });
            }
        });

        // 启用快捷方式拖拽功能
        this.setupShortcutDragAndDrop();
    }

    getGridPosition(x, y) {
        const gridContainer = document.getElementById('grid-container');
        const rect = gridContainer.getBoundingClientRect();
        const cols = this.config.grid_size[0];
        const rows = this.config.grid_size[1];

        const cellWidth = rect.width / cols;
        const cellHeight = rect.height / rows;

        const col = Math.floor(x / cellWidth);
        const row = Math.floor(y / cellHeight);

        return [Math.min(col, cols - 1), Math.min(row, rows - 1)];
    }

    getGridItemFromPoint(clientX, clientY) {
        // 方法1: 使用 elementFromPoint 直接获取元素（更准确）
        const elementAtPoint = document.elementFromPoint(clientX, clientY);
        if (elementAtPoint) {
            // 查找最近的网格项
            const gridItem = elementAtPoint.closest('.grid-item');
            if (gridItem && gridItem.dataset.position) {
                console.log(`直接命中网格项: [${gridItem.dataset.position}]`);
                return gridItem;
            }
        }

        // 方法2: 如果直接命中失败，使用计算方式（备用方案）
        const gridContainer = document.getElementById('grid-container');
        const rect = gridContainer.getBoundingClientRect();

        // 计算相对于网格容器的坐标
        const x = clientX - rect.left;
        const y = clientY - rect.top;

        const cols = this.config.grid_size[0];
        const rows = this.config.grid_size[1];
        const cellWidth = rect.width / cols;
        const cellHeight = rect.height / rows;

        // 使用更精确的计算方式，考虑网格项的边距和间距
        const col = Math.floor(x / cellWidth);
        const row = Math.floor(y / cellHeight);

        console.log(`计算方式: 鼠标(${clientX}, ${clientY}) -> 网格相对位置(${x.toFixed(1)}, ${y.toFixed(1)}) -> 网格坐标(${col}, ${row})`);
        console.log(`网格容器: 宽度=${rect.width.toFixed(1)}, 高度=${rect.height.toFixed(1)}, 单元格=${cellWidth.toFixed(1)}x${cellHeight.toFixed(1)}`);

        // 边界检查
        if (col >= 0 && col < cols && row >= 0 && row < rows) {
            const targetElement = document.querySelector(`[data-position="${col},${row}"]`);
            console.log(`目标元素: ${targetElement ? '找到' : '未找到'} [${col},${row}]`);
            return targetElement;
        }

        console.log(`位置超出边界: (${col}, ${row}) 不在 (0-${cols-1}, 0-${rows-1}) 范围内`);
        return null;
    }

    getPositionFromGridItem(gridItem) {
        const position = gridItem.dataset.position.split(',');
        return [parseInt(position[0]), parseInt(position[1])];
    }

    setupShortcutDragAndDrop() {
        // 这个方法现在主要用于设置全局拖拽相关的样式和状态
        // 具体的拖拽功能在 setupShortcutDragForItem 中为每个项单独设置
    }

    setupShortcutDragForItem(gridItem, shortcut) {
        let isDragging = false;
        let dragStartTimeout = null;

        // 鼠标按下事件
        gridItem.addEventListener('mousedown', (e) => {
            // 只处理左键
            if (e.button !== 0) return;

            // 添加延迟，避免与点击事件冲突
            dragStartTimeout = setTimeout(() => {
                isDragging = true;
                this.startShortcutDrag(gridItem, shortcut, e);
            }, 150); // 增加延迟时间，确保点击事件能正常触发
        });

        // 鼠标抬起事件
        gridItem.addEventListener('mouseup', () => {
            if (dragStartTimeout) {
                clearTimeout(dragStartTimeout);
                dragStartTimeout = null;
            }
            isDragging = false;
        });

        // 鼠标移动事件
        gridItem.addEventListener('mousemove', (e) => {
            if (dragStartTimeout && (Math.abs(e.movementX) > 3 || Math.abs(e.movementY) > 3)) {
                // 如果鼠标移动超过阈值，立即开始拖拽
                clearTimeout(dragStartTimeout);
                dragStartTimeout = null;
                isDragging = true;
                this.startShortcutDrag(gridItem, shortcut, e);
            }
        });

        // 鼠标离开事件
        gridItem.addEventListener('mouseleave', () => {
            if (dragStartTimeout) {
                clearTimeout(dragStartTimeout);
                dragStartTimeout = null;
            }
        });
    }

    startShortcutDrag(element, shortcut, startEvent) {
        console.log('开始拖拽快捷方式:', shortcut.name);

        element.classList.add('dragging');

        // 创建拖拽指示器
        this.createDragIndicator(shortcut);

        const onMouseMove = (e) => {
            // 清除所有拖拽目标高亮
            document.querySelectorAll('.grid-item').forEach(item => {
                item.classList.remove('drag-target', 'drag-invalid');
            });

            const target = this.getGridItemFromPoint(e.clientX, e.clientY);
            if (target && target !== element) {
                if (!target.classList.contains('occupied')) {
                    // 可以放置的位置
                    target.classList.add('drag-target');
                    console.log(`可放置目标: [${target.dataset.position}]`);
                } else {
                    // 已被占用的位置
                    target.classList.add('drag-invalid');
                    console.log(`无效目标(已占用): [${target.dataset.position}]`);
                }
            }
        };

        const onMouseUp = async (e) => {
            console.log('结束拖拽快捷方式:', shortcut.name);

            // 恢复元素样式
            element.classList.remove('dragging');

            // 清除所有拖拽目标高亮
            document.querySelectorAll('.grid-item').forEach(item => {
                item.classList.remove('drag-target', 'drag-invalid');
            });

            const target = this.getGridItemFromPoint(e.clientX, e.clientY);
            if (target && !target.classList.contains('occupied') && target !== element) {
                const newPosition = this.getPositionFromGridItem(target);
                console.log('移动快捷方式到新位置:', newPosition);
                try {
                    await this.moveShortcut(shortcut.id, newPosition);
                    this.showNotification(`已移动 ${shortcut.name}`, 'success');
                } catch (error) {
                    console.error('移动快捷方式失败:', error);
                    this.showNotification('移动失败', 'error');
                }
            }

            // 移除事件监听器
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);

            // 清理拖拽指示器
            this.removeDragIndicator();
        };

        // 添加事件监听器
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);

        // 阻止默认行为
        startEvent.preventDefault();
    }

    createDragIndicator(shortcut) {
        // 移除现有的指示器
        this.removeDragIndicator();

        // 创建拖拽指示器
        const indicator = document.createElement('div');
        indicator.id = 'drag-indicator';
        indicator.className = 'drag-indicator';
        indicator.innerHTML = `
            <div class="drag-indicator-icon">${shortcut.icon ? `<img src="${shortcut.icon}" alt="">` : '📁'}</div>
            <div class="drag-indicator-name">${shortcut.name}</div>
        `;

        document.body.appendChild(indicator);
    }

    removeDragIndicator() {
        const indicator = document.getElementById('drag-indicator');
        if (indicator) {
            indicator.remove();
        }
    }

    renderCategories() {
        const categoryList = document.getElementById('category-list');
        categoryList.innerHTML = '';

        this.config.categories.forEach((category, index) => {
            const categoryItem = document.createElement('div');
            categoryItem.className = `category-item ${category.id === this.currentCategory ? 'active' : ''}`;
            categoryItem.draggable = category.id !== 'default'; // 默认分类不可拖拽
            categoryItem.dataset.categoryId = category.id;
            categoryItem.innerHTML = `
                <div class="category-info">
                    <div class="category-color" style="background-color: ${category.color || '#3498db'}"></div>
                    <span class="category-name">${category.name}</span>
                </div>
                <div class="edit-actions">
                    <button class="edit-action-btn modify-btn" onclick="app.modifyCategory('${category.id}')" title="修改">✏️</button>
                    ${category.id !== 'default' ? `<button class="edit-action-btn delete-btn" onclick="app.deleteCategory('${category.id}')" title="删除">🗑️</button>` : ''}
                </div>
            `;

            categoryItem.addEventListener('click', async (e) => {
                // 避免在点击编辑按钮时触发分类选择
                if (!e.target.closest('.edit-actions')) {
                    await this.selectCategory(category.id);
                }
            });

            // 添加拖拽事件
            if (category.id !== 'default') {
                this.setupCategoryDragEvents(categoryItem);
            }

            categoryList.appendChild(categoryItem);
        });
    }

    setupCategoryDragEvents(categoryItem) {
        categoryItem.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', categoryItem.dataset.categoryId);
            categoryItem.classList.add('dragging');
        });

        categoryItem.addEventListener('dragend', () => {
            categoryItem.classList.remove('dragging');
        });

        categoryItem.addEventListener('dragover', (e) => {
            e.preventDefault();
            const draggingItem = document.querySelector('.category-item.dragging');
            if (draggingItem && draggingItem !== categoryItem) {
                categoryItem.classList.add('drag-target');
            }
        });

        categoryItem.addEventListener('dragleave', () => {
            categoryItem.classList.remove('drag-target');
        });

        categoryItem.addEventListener('drop', async (e) => {
            e.preventDefault();
            categoryItem.classList.remove('drag-target');

            const draggedCategoryId = e.dataTransfer.getData('text/plain');
            const targetCategoryId = categoryItem.dataset.categoryId;

            if (draggedCategoryId !== targetCategoryId) {
                await this.reorderCategories(draggedCategoryId, targetCategoryId);
            }
        });
    }

    async reorderCategories(draggedId, targetId) {
        const categories = [...this.config.categories];
        const draggedIndex = categories.findIndex(c => c.id === draggedId);
        const targetIndex = categories.findIndex(c => c.id === targetId);

        if (draggedIndex !== -1 && targetIndex !== -1) {
            // 移动分类
            const [draggedCategory] = categories.splice(draggedIndex, 1);
            categories.splice(targetIndex, 0, draggedCategory);

            this.config.categories = categories;
            await this.saveConfig();
            this.renderCategories();
        }
    }

    renderGrid() {
        console.log('renderGrid() 被调用，调用栈:', new Error().stack);

        const gridContainer = document.getElementById('grid-container');
        const currentCategoryName = document.getElementById('current-category-name');

        // 更新当前分类名称
        const category = this.config.categories.find(c => c.id === this.currentCategory);
        currentCategoryName.textContent = category ? category.name : '默认分类';

        // 检查是否需要重新渲染（包含快捷方式数据）
        const shortcutsInCategory = this.config.shortcuts.filter(s => s.category_id === this.currentCategory);
        const shortcutsHash = shortcutsInCategory.map(s => `${s.id}-${s.position.join(',')}`).join('|');
        const currentGridKey = `${this.currentCategory}-${this.config.grid_size.join('x')}-${shortcutsHash}`;

        console.log('当前网格键:', currentGridKey);
        console.log('上次网格键:', this.lastGridKey);

        if (this.lastGridKey === currentGridKey && gridContainer.children.length > 0) {
            console.log('网格无需重新渲染，使用缓存');
            return; // 快速返回，无需重新渲染
        }
        this.lastGridKey = currentGridKey;
        console.log('重新渲染网格，原因: 缓存键不匹配或容器为空');

        // 使用 DocumentFragment 提高性能
        const fragment = document.createDocumentFragment();

        // 清空网格
        gridContainer.innerHTML = '';

        const [cols, rows] = this.config.grid_size;

        // 创建网格项目
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                const gridItem = document.createElement('div');
                gridItem.className = 'grid-item';
                gridItem.dataset.position = `${col},${row}`;
                
                // 查找该位置的快捷方式
                const shortcut = this.config.shortcuts.find(s => 
                    s.category_id === this.currentCategory && 
                    s.position[0] === col && 
                    s.position[1] === row
                );
                
                if (shortcut) {
                    gridItem.classList.add('occupied');

                    // 先显示加载中的状态
                    gridItem.innerHTML = `
                        <div class="shortcut-icon">⏳</div>
                        <div class="shortcut-name">${shortcut.name}</div>
                    `;

                    // 异步加载图标
                    this.loadShortcutIcon(gridItem, shortcut);
                    
                    // 单击直接启动程序
                    gridItem.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();

                        console.log('点击启动快捷方式:', shortcut.name);
                        this.openShortcut(shortcut);
                    });
                    
                    gridItem.addEventListener('contextmenu', (e) => {
                        e.preventDefault();
                        this.showShortcutContextMenu(shortcut, e);
                    });

                    // 添加拖拽功能
                    this.setupShortcutDragForItem(gridItem, shortcut);
                } else {
                    // 空的网格项 - 添加点击事件来添加快捷方式
                    gridItem.classList.add('empty');
                    gridItem.innerHTML = `
                        <div class="add-shortcut-hint">
                            <div class="add-icon">+</div>
                            <div class="add-text">添加应用</div>
                        </div>
                    `;

                    gridItem.addEventListener('click', () => {
                        this.showAddShortcutDialog([col, row]);
                    });
                }

                fragment.appendChild(gridItem);
            }
        }

        // 一次性添加所有网格项，提高性能
        gridContainer.appendChild(fragment);

        // 简化动画，提高响应速度
        gridContainer.style.opacity = '1';
    }

    async isDirectory(path) {
        try {
            return await invoke('is_directory', { path: path });
        } catch (error) {
            return false;
        }
    }

    async getFileIcon(path) {
        // 首先检查是否为文件夹
        try {
            const isDirectory = await this.isDirectory(path);
            if (isDirectory) {
                return '📁'; // 文件夹使用文件夹图标
            }
        } catch (error) {
            // 如果检查失败，继续后续逻辑
        }

        try {
            // 添加超时控制，防止长时间等待
            const timeoutPromise = new Promise((_, reject) => {
                setTimeout(() => reject(new Error('图标获取超时')), 5000);
            });

            const iconPromise = invoke('get_file_icon', { filePath: path });

            // 使用Promise.race来实现超时控制
            const realIcon = await Promise.race([iconPromise, timeoutPromise]);

            if (realIcon) {
                if (realIcon.startsWith('data:image/')) {
                    // 返回真实的图标数据
                    return `<img src="${realIcon}" alt="icon" style="width: 100%; height: 100%; object-fit: contain; border-radius: 4px;">`;
                } else if (realIcon === 'shortcut_created' || realIcon === 'exe_detected' || realIcon === 'exe_icon') {
                    // 成功提取图标或检测到支持的文件类型

                    // 根据文件扩展名返回不同的图标
                    const ext = path.split('.').pop()?.toLowerCase();
                    if (ext === 'bat' || ext === 'cmd') {
                        return '⚡'; // 批处理文件使用闪电图标
                    } else if (ext === 'ps1') {
                        return '💙'; // PowerShell脚本使用蓝心图标
                    } else if (ext === 'py') {
                        return '🐍'; // Python脚本使用蛇图标
                    } else if (ext === 'js') {
                        return '🟨'; // JavaScript使用黄色方块
                    } else if (ext === 'vbs') {
                        return '📜'; // VBScript使用卷轴图标
                    } else {
                        return '💻'; // 其他可执行文件使用电脑图标
                    }
                }
            }
        } catch (error) {
            // 静默处理错误
        }

        // 回退到 emoji 图标
        const ext = path.split('.').pop()?.toLowerCase();
        const iconMap = {
            // 可执行文件
            'exe': '⚙️',
            'msi': '📦',
            'app': '📱',
            'deb': '📦',
            'rpm': '📦',

            // 脚本文件
            'bat': '⚡',
            'cmd': '⚡',
            'sh': '⚡',
            'bash': '⚡',
            'ps1': '💙',
            'py': '🐍',
            'js': '🟨',
            'ts': '🔷',
            'php': '🐘',
            'rb': '💎',
            'go': '🐹',
            'rs': '🦀',
            'java': '☕',
            'c': '🔧',
            'cpp': '🔧',
            'h': '🔧',
            'cs': '🔷',
            'vb': '🔷',

            // 文档文件
            'txt': '📄',
            'md': '📝',
            'rtf': '📄',
            'pdf': '📕',
            'doc': '📘',
            'docx': '📘',
            'xls': '📗',
            'xlsx': '📗',
            'ppt': '📙',
            'pptx': '📙',
            'odt': '📄',
            'ods': '📊',
            'odp': '📊',

            // 图像文件
            'jpg': '🖼️',
            'jpeg': '🖼️',
            'png': '🖼️',
            'gif': '🖼️',
            'bmp': '🖼️',
            'svg': '🎨',
            'ico': '🖼️',
            'webp': '🖼️',
            'tiff': '🖼️',
            'psd': '🎨',
            'ai': '🎨',

            // 音频文件
            'mp3': '🎵',
            'wav': '🎵',
            'flac': '🎵',
            'aac': '🎵',
            'ogg': '🎵',
            'wma': '🎵',
            'm4a': '🎵',

            // 视频文件
            'mp4': '🎬',
            'avi': '🎬',
            'mkv': '🎬',
            'mov': '🎬',
            'wmv': '🎬',
            'flv': '🎬',
            'webm': '🎬',
            'm4v': '🎬',

            // 压缩文件
            'zip': '📦',
            'rar': '📦',
            '7z': '📦',
            'tar': '📦',
            'gz': '📦',
            'bz2': '📦',
            'xz': '📦',

            // 配置文件
            'json': '⚙️',
            'xml': '⚙️',
            'yaml': '⚙️',
            'yml': '⚙️',
            'toml': '⚙️',
            'ini': '⚙️',
            'cfg': '⚙️',
            'conf': '⚙️',

            // 数据库文件
            'db': '🗄️',
            'sqlite': '🗄️',
            'sql': '🗄️',
            'mdb': '🗄️',

            // 字体文件
            'ttf': '🔤',
            'otf': '🔤',
            'woff': '🔤',
            'woff2': '🔤',

            // 其他常见文件
            'log': '📋',
            'csv': '📊',
            'html': '🌐',
            'htm': '🌐',
            'css': '🎨',
            'iso': '💿',
            'dmg': '💿'
        };

        return iconMap[ext] || '📄';
    }

    async loadShortcutIcon(gridItem, shortcut) {
        try {
            const iconContent = await this.getFileIcon(shortcut.path);
            const iconElement = gridItem.querySelector('.shortcut-icon');

            if (iconElement) {
                iconElement.innerHTML = iconContent;
            }
        } catch (error) {
            const iconElement = gridItem.querySelector('.shortcut-icon');
            if (iconElement) {
                iconElement.innerHTML = '📄'; // 默认文件图标
            }
        }
    }

    async openShortcut(shortcut) {
        try {
            console.log('尝试打开快捷方式:', shortcut);

            // 添加点击反馈
            const gridItem = document.querySelector(`[data-position="${shortcut.position[0]},${shortcut.position[1]}"]`);
            if (gridItem) {
                gridItem.style.transform = 'scale(0.95)';
                setTimeout(() => {
                    gridItem.style.transform = 'scale(1)';
                }, 150);
            }

            console.log('调用 open_file_or_folder，路径:', shortcut.path);
            await invoke('open_file_or_folder', { path: shortcut.path });
            console.log('文件打开成功');

            this.showNotification(`已打开: ${shortcut.name}`, 'success');

            // 成功打开后可以选择隐藏窗口
            if (this.config?.window_settings?.auto_hide_delay < 1000) {
                setTimeout(async () => {
                    try {
                        await invoke('hide_main_window');
                    } catch (error) {
                        console.error('自动隐藏窗口失败:', error);
                    }
                }, 500);
            }

        } catch (error) {
            console.error('打开文件失败:', error);
            this.showNotification('打开失败: ' + error, 'error');
        }
    }

    showNotification(message, type = 'info') {
        // 创建通知元素
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;

        // 添加到页面
        document.body.appendChild(notification);

        // 显示动画
        setTimeout(() => {
            notification.classList.add('show');
        }, 10);

        // 自动隐藏
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }

    async selectCategory(categoryId) {
        this.currentCategory = categoryId;
        // 保存当前分类到配置
        this.config.current_category = categoryId;
        try {
            await this.saveConfig();
        } catch (error) {
            console.error('保存当前分类失败:', error);
        }
        this.renderCategories();
        this.renderGrid();
    }

    showCategoryDialog() {
        document.getElementById('category-dialog').classList.remove('hidden');
        document.getElementById('category-name-input').value = '';
        document.getElementById('category-name-input').focus();
        
        // 重置颜色选择
        document.querySelectorAll('.color-option').forEach(opt => opt.classList.remove('selected'));
        document.querySelector('.color-option[data-color="#3498db"]').classList.add('selected');
        this.selectedColor = '#3498db';
    }

    hideCategoryDialog() {
        document.getElementById('category-dialog').classList.add('hidden');
    }

    async addCategory() {
        const nameInput = document.getElementById('category-name-input');
        const name = nameInput.value.trim();

        if (!name) {
            alert('请输入分类名称');
            return;
        }

        if (this.editingCategoryId) {
            // 编辑现有分类
            const category = this.config.categories.find(c => c.id === this.editingCategoryId);
            if (category) {
                category.name = name;
                category.color = this.selectedColor;
            }
        } else {
            // 添加新分类
            const newCategory = {
                id: Date.now().toString(),
                name: name,
                color: this.selectedColor
            };
            this.config.categories.push(newCategory);
        }

        await this.saveConfig();
        this.renderCategories();
        this.hideCategoryDialog();
    }

    async editCategory(categoryId) {
        const category = this.config.categories.find(c => c.id === categoryId);
        if (!category) return;

        // 显示编辑对话框
        this.showEditCategoryDialog(category);
    }



    showEditCategoryDialog(category) {
        // 复用添加分类对话框，但修改标题和按钮文本
        const dialog = document.getElementById('category-dialog');
        const title = dialog.querySelector('h3');
        const nameInput = document.getElementById('category-name-input');
        const confirmBtn = document.getElementById('confirm-category-btn');

        title.textContent = '编辑分类';
        nameInput.value = category.name;
        confirmBtn.textContent = '保存';

        // 设置当前选中的颜色
        document.querySelectorAll('.color-option').forEach(opt => opt.classList.remove('selected'));
        const colorOption = document.querySelector(`[data-color="${category.color}"]`);
        if (colorOption) {
            colorOption.classList.add('selected');
            this.selectedColor = category.color;
        }

        dialog.classList.remove('hidden');
        nameInput.focus();
        nameInput.select();

        // 临时存储正在编辑的分类ID
        this.editingCategoryId = category.id;
    }

    showCategoryDialog() {
        const dialog = document.getElementById('category-dialog');
        const title = dialog.querySelector('h3');
        const confirmBtn = document.getElementById('confirm-category-btn');

        title.textContent = '添加分类';
        confirmBtn.textContent = '确认';

        document.getElementById('category-name-input').value = '';
        document.getElementById('category-name-input').focus();

        // 重置颜色选择
        document.querySelectorAll('.color-option').forEach(opt => opt.classList.remove('selected'));
        document.querySelector('.color-option[data-color="#3498db"]').classList.add('selected');
        this.selectedColor = '#3498db';

        dialog.classList.remove('hidden');

        // 清除编辑状态
        this.editingCategoryId = null;
    }

    async addShortcut(path, name, position) {
        // 检查位置是否已被占用
        const existingShortcut = this.config.shortcuts.find(s =>
            s.category_id === this.currentCategory &&
            s.position[0] === position[0] &&
            s.position[1] === position[1]
        );

        if (existingShortcut) {
            alert('该位置已被占用');
            return;
        }

        const newShortcut = {
            id: Date.now().toString(),
            name: name,
            path: path,
            category_id: this.currentCategory,
            position: position
        };

        this.config.shortcuts.push(newShortcut);
        await this.saveConfig();

        // 强制刷新网格，清除缓存
        this.lastGridKey = null;
        this.renderGrid();

        console.log('快捷方式添加完成，网格已刷新');
    }

    async moveShortcut(shortcutId, newPosition) {
        console.log(`移动快捷方式 ${shortcutId} 到位置 [${newPosition[0]}, ${newPosition[1]}]`);

        // 检查新位置是否已被占用
        const existingShortcut = this.config.shortcuts.find(s =>
            s.category_id === this.currentCategory &&
            s.position[0] === newPosition[0] &&
            s.position[1] === newPosition[1]
        );

        if (existingShortcut) {
            throw new Error('目标位置已被占用');
        }

        // 查找要移动的快捷方式
        const shortcut = this.config.shortcuts.find(s => s.id === shortcutId);
        if (!shortcut) {
            throw new Error('找不到要移动的快捷方式');
        }

        const oldPosition = [...shortcut.position];

        // 更新快捷方式位置
        shortcut.position = newPosition;

        try {
            await this.saveConfig();
            console.log(`快捷方式 ${shortcut.name} 从 [${oldPosition[0]}, ${oldPosition[1]}] 移动到 [${newPosition[0]}, ${newPosition[1]}]`);

            // 强制刷新网格，清除缓存
            this.lastGridKey = null;
            this.renderGrid();
        } catch (error) {
            // 如果保存失败，恢复原位置
            shortcut.position = oldPosition;
            throw new Error(`保存配置失败: ${error.message}`);
        }
    }

    async removeShortcut(shortcutId) {
        try {
            // 找到要删除的快捷方式
            const shortcut = this.config.shortcuts.find(s => s.id === shortcutId);
            if (!shortcut) {
                return;
            }

            // 删除快捷方式
            this.config.shortcuts = this.config.shortcuts.filter(s => s.id !== shortcutId);

            // 保存配置
            await this.saveConfig();

            // 刷新界面
            this.renderGrid();

        } catch (error) {
            // 创建一个标记为已处理的错误，避免全局错误处理
            const deleteError = new Error(`删除快捷方式失败: ${error.message || error}`);
            deleteError.isHandled = true;
            throw deleteError;
        }
    }

    showShortcutContextMenu(shortcut, event) {
        // 移除已存在的右键菜单
        const existingMenu = document.querySelector('.context-menu');
        if (existingMenu) {
            existingMenu.remove();
        }

        // 创建右键菜单
        const menu = document.createElement('div');
        menu.className = 'context-menu';
        menu.innerHTML = `
            <div class="context-menu-item" data-action="rename">重命名</div>
            <div class="context-menu-item" data-action="delete">删除</div>
        `;

        // 设置菜单位置
        menu.style.left = event.clientX + 'px';
        menu.style.top = event.clientY + 'px';

        // 添加到页面
        document.body.appendChild(menu);

        // 防止菜单上的鼠标事件触发主界面隐藏
        menu.addEventListener('mouseenter', () => {
            // 静默处理
        });

        menu.addEventListener('mouseleave', () => {
            // 静默处理
        });

        // 添加点击事件
        menu.addEventListener('click', async (e) => {
            const action = e.target.dataset.action;
            if (action === 'delete') {
                if (confirm('确定要删除这个快捷方式吗？')) {
                    // removeShortcut 方法内部已经处理了成功/失败通知
                    await this.removeShortcut(shortcut.id);
                }
            } else if (action === 'rename') {
                const newName = prompt('请输入新名称:', shortcut.name);
                if (newName && newName.trim()) {
                    try {
                        await this.renameShortcut(shortcut.id, newName.trim());
                    } catch (error) {
                        // 错误已在方法内部处理
                    }
                }
            }
            this.closeContextMenu();
        });

        // 点击其他地方关闭菜单
        const closeMenu = (e) => {
            if (!menu.contains(e.target)) {
                this.closeContextMenu();
                document.removeEventListener('click', closeMenu);
                document.removeEventListener('keydown', handleEscape);
            }
        };

        // ESC键关闭菜单
        const handleEscape = (e) => {
            if (e.key === 'Escape') {
                this.closeContextMenu();
                document.removeEventListener('click', closeMenu);
                document.removeEventListener('keydown', handleEscape);
            }
        };

        setTimeout(() => {
            document.addEventListener('click', closeMenu);
            document.addEventListener('keydown', handleEscape);
        }, 0);
    }

    closeContextMenu() {
        const menu = document.querySelector('.context-menu');
        if (menu) {
            menu.remove();
        }
    }

    // 检查是否有活动的菜单或对话框
    hasActiveOverlay() {
        return !!(
            document.querySelector('.context-menu') ||
            document.querySelector('.dialog:not(.hidden)') ||
            this.isLocked
        );
    }

    async renameShortcut(shortcutId, newName) {
        try {
            const shortcut = this.config.shortcuts.find(s => s.id === shortcutId);
            if (!shortcut) {
                throw new Error('快捷方式不存在');
            }

            shortcut.name = newName;

            await this.saveConfig();
            this.renderGrid();

        } catch (error) {
            // 创建一个标记为已处理的错误
            const renameError = new Error(`重命名失败: ${error.message || error}`);
            renameError.isHandled = true;
            throw renameError;
        }
    }

    selectShortcut(gridItem, shortcut) {
        console.log('selectShortcut 被调用:', shortcut.name, '位置:', shortcut.position);

        // 清除之前的选择
        document.querySelectorAll('.grid-item').forEach(item => {
            item.classList.remove('selected');
        });

        // 选择当前项
        gridItem.classList.add('selected');
        this.selectedShortcut = shortcut;

        // 显示快捷方式信息
        this.showShortcutInfo(shortcut);

        console.log('selectShortcut 完成，没有触发网格重新渲染');
    }

    showShortcutInfo(shortcut) {
        // 在界面上显示快捷方式的详细信息
        let infoPanel = document.getElementById('shortcut-info-panel');
        if (!infoPanel) {
            infoPanel = document.createElement('div');
            infoPanel.id = 'shortcut-info-panel';
            infoPanel.className = 'shortcut-info-panel';
            document.querySelector('.storage-area').appendChild(infoPanel);
        }

        infoPanel.innerHTML = `
            <div class="info-header">
                <h4>快捷方式信息</h4>
                <button class="close-info-btn" onclick="this.parentElement.parentElement.style.display='none'">×</button>
            </div>
            <div class="info-content">
                <p><strong>名称:</strong> ${shortcut.name}</p>
                <p><strong>路径:</strong> ${shortcut.path}</p>
                <p><strong>位置:</strong> 第${shortcut.position[1] + 1}行，第${shortcut.position[0] + 1}列</p>
                <div class="info-actions">
                    <button onclick="app.openShortcut(app.selectedShortcut)" class="info-btn open-btn">打开</button>
                    <button onclick="app.showShortcutContextMenu(app.selectedShortcut, {clientX: 400, clientY: 300})" class="info-btn edit-btn">编辑</button>
                </div>
            </div>
        `;

        infoPanel.style.display = 'block';
    }



    // 编辑模式相关方法
    toggleEditMode() {
        this.isEditMode = !this.isEditMode;
        const editBtn = document.getElementById('edit-category-btn');

        if (this.isEditMode) {
            editBtn.style.background = 'rgba(52, 152, 219, 0.3)';
            editBtn.style.color = '#3498db';
            this.showEditActions();
        } else {
            editBtn.style.background = 'rgba(255, 255, 255, 0.1)';
            editBtn.style.color = 'white';
            this.hideEditActions();
        }
    }

    showEditActions() {
        const categoryItems = document.querySelectorAll('.category-item');
        categoryItems.forEach(item => {
            item.classList.add('edit-mode');
        });
    }

    hideEditActions() {
        const categoryItems = document.querySelectorAll('.category-item');
        categoryItems.forEach(item => {
            item.classList.remove('edit-mode');
        });
    }

    modifyCategory(categoryId) {
        const category = this.config.categories.find(cat => cat.id === categoryId);
        if (category) {
            this.showCategoryDialog(category);
        }
    }

    async deleteCategory(categoryId) {
        console.log('删除分类开始:', categoryId);

        // 检查是否为默认分类
        if (categoryId === 'default') {
            this.showNotification('默认分类不能删除', 'error');
            return;
        }

        if (confirm('确定要删除这个分类吗？分类中的应用将移动到默认分类。')) {
            try {
                console.log('开始删除分类操作...');

                // 统计需要移动的快捷方式数量
                const shortcutsToMove = this.config.shortcuts.filter(shortcut => shortcut.category_id === categoryId);
                console.log(`找到 ${shortcutsToMove.length} 个快捷方式需要移动到默认分类`);

                // 将分类中的应用移动到默认分类
                this.config.shortcuts.forEach(shortcut => {
                    if (shortcut.category_id === categoryId) {
                        shortcut.category_id = 'default';
                        console.log(`移动快捷方式: ${shortcut.name}`);
                    }
                });

                // 删除分类
                const beforeCount = this.config.categories.length;
                this.config.categories = this.config.categories.filter(cat => cat.id !== categoryId);
                const afterCount = this.config.categories.length;
                console.log(`分类数量: ${beforeCount} -> ${afterCount}`);

                // 如果删除的是当前分类，切换到默认分类
                if (this.currentCategory === categoryId) {
                    this.currentCategory = 'default';
                    this.config.current_category = 'default';
                    console.log('切换到默认分类');
                }

                // 保存配置
                console.log('保存配置...');
                await this.saveConfig();

                // 刷新界面
                this.renderCategories();
                this.renderGrid();

                console.log('删除分类完成');

            } catch (error) {
                console.error('删除分类失败:', error);
                // 创建一个标记为已处理的错误，避免全局错误处理
                const deleteError = new Error(`删除分类失败: ${error.message || error}`);
                deleteError.isHandled = true;
                throw deleteError;
            }
        }
    }

    // 锁定功能
    toggleLock() {
        this.isLocked = !this.isLocked;
        const lockBtn = document.getElementById('lock-btn');

        if (this.isLocked) {
            lockBtn.textContent = '🔒';
            lockBtn.classList.add('locked');
            lockBtn.title = '解锁界面';
            this.showNotification('界面已锁定，不会自动隐藏');
        } else {
            lockBtn.textContent = '🔓';
            lockBtn.classList.remove('locked');
            lockBtn.title = '锁定界面';
            this.showNotification('界面已解锁，将自动隐藏');
        }
    }

    // 添加快捷方式相关方法
    showAddShortcutDialog(position) {
        this.selectedPosition = position;
        const dialog = document.getElementById('shortcut-dialog');
        const nameInput = document.getElementById('shortcut-name-input');
        const pathInput = document.getElementById('shortcut-path-input');
        const pathHint = document.getElementById('path-hint');

        // 清空输入
        nameInput.value = '';
        pathInput.value = '';

        // 重置路径提示
        if (pathHint) {
            pathHint.textContent = '未选择任何文件';
            pathHint.style.color = 'rgba(255, 255, 255, 0.5)';
        }

        dialog.classList.remove('hidden');
        nameInput.focus();
    }

    hideShortcutDialog() {
        const dialog = document.getElementById('shortcut-dialog');
        dialog.classList.add('hidden');
        this.selectedPosition = null;
    }

    async browseForFile() {
        try {
            const result = await invoke('select_file');
            if (result) {
                const pathInput = document.getElementById('shortcut-path-input');
                const nameInput = document.getElementById('shortcut-name-input');

                pathInput.value = result;

                // 更新路径提示
                const fileName = result.split(/[/\\]/).pop();
                const pathHint = document.getElementById('path-hint');
                if (pathHint) {
                    pathHint.textContent = `已选择文件: ${fileName}`;
                    pathHint.style.color = '#27ae60';
                }

                // 自动填充名称（从路径中提取文件名）
                if (!nameInput.value) {
                    const nameWithoutExt = fileName.replace(/\.[^/.]+$/, "");
                    nameInput.value = nameWithoutExt;
                }
            }
        } catch (error) {
            console.error('选择文件失败:', error);
            this.showNotification('选择文件失败: ' + error.message, 'error');
        }
    }

    async browseForFolder() {
        try {
            const result = await invoke('select_folder');
            if (result) {
                const pathInput = document.getElementById('shortcut-path-input');
                const nameInput = document.getElementById('shortcut-name-input');

                pathInput.value = result;

                // 更新路径提示
                const folderName = result.split(/[/\\]/).pop();
                const pathHint = document.getElementById('path-hint');
                if (pathHint) {
                    pathHint.textContent = `已选择文件夹: ${folderName}`;
                    pathHint.style.color = '#f39c12';
                }

                // 自动填充名称（从路径中提取文件夹名）
                if (!nameInput.value) {
                    nameInput.value = folderName;
                }
            }
        } catch (error) {
            console.error('选择文件夹失败:', error);
            this.showNotification('选择文件夹失败: ' + error.message, 'error');
        }
    }

    async confirmAddShortcut() {
        const nameInput = document.getElementById('shortcut-name-input');
        const pathInput = document.getElementById('shortcut-path-input');

        const name = nameInput.value.trim();
        const path = pathInput.value.trim();

        if (!name) {
            this.showNotification('请输入快捷方式名称', 'error');
            nameInput.focus();
            return;
        }

        if (!path) {
            this.showNotification('请选择文件或文件夹', 'error');
            return;
        }

        try {
            await this.addShortcut(path, name, this.selectedPosition);
            this.hideShortcutDialog();
            this.showNotification('快捷方式添加成功', 'success');
        } catch (error) {
            console.error('添加快捷方式失败:', error);
            this.showNotification('添加快捷方式失败: ' + error.message, 'error');
        }
    }
}

// 全局错误处理
window.addEventListener('error', () => {
    // 静默处理错误
});

window.addEventListener('unhandledrejection', (event) => {
    // 检查是否是已标记为已处理的错误
    const error = event.reason;
    const isHandledError = error?.isHandled || false;

    if (!isHandledError) {
        // 只在开发环境记录未处理的错误
        // console.error('未处理的错误:', error);
    }

    // 阻止默认的错误处理
    event.preventDefault();
});

// 初始化应用
try {
    const app = new DeskNestApp();
    window.app = app; // 全局引用，便于调试和错误处理
} catch (error) {
    console.error('应用初始化失败:', error);
    document.body.innerHTML = `
        <div style="
            display: flex;
            align-items: center;
            justify-content: center;
            height: 100vh;
            color: white;
            text-align: center;
            font-family: 'Microsoft YaHei', sans-serif;
        ">
            <div>
                <h2>应用初始化失败</h2>
                <p>请刷新页面重试</p>
                <button onclick="location.reload()" style="
                    padding: 10px 20px;
                    background: #3498db;
                    color: white;
                    border: none;
                    border-radius: 5px;
                    cursor: pointer;
                    margin-top: 20px;
                ">刷新页面</button>
            </div>
        </div>
    `;
}
