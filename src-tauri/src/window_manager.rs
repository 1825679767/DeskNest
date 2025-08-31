use tauri::{AppHandle, Manager, Window, WindowBuilder, WindowUrl};

pub struct WindowManager;

impl WindowManager {
    pub async fn show_main_window(window: &Window) -> Result<(), String> {
        println!("WindowManager::show_main_window 被调用");
        let app = window.app_handle();

        // 检查主窗口是否已存在
        if let Some(main_window) = app.get_window("main") {
            println!("主窗口已存在，检查状态并重新显示");

            // 先尝试关闭现有窗口，避免状态异常
            let _ = main_window.close();
            println!("已关闭现有主窗口，将创建新窗口");
        }

        // 如果主窗口不存在，创建新的
        println!("创建新的主窗口");

        // 获取屏幕尺寸 - 使用逻辑像素
        let (_logical_width, logical_height, x_pos) = if let Ok(Some(monitor)) = window.primary_monitor() {
            let size = monitor.size();
            let scale_factor = monitor.scale_factor();
            let logical_width = size.width as f64 / scale_factor;
            let logical_height = size.height as f64 / scale_factor;

            println!("主窗口屏幕信息: {}x{} (逻辑), 缩放: {}", logical_width, logical_height, scale_factor);

            (logical_width, logical_height, logical_width - 560.0)
        } else {
            println!("无法获取主显示器信息，使用默认值");
            (1920.0, 1080.0, 1360.0) // 默认值
        };

        // 创建紧凑的主窗口 - 减少宽度，保持全高
        let window_width = 560.0;  // 更新宽度到560px以确保分类区域完全可见
        let window_height = logical_height; // 保持全屏高度

        println!("主窗口位置: ({}, 0), 尺寸: {}x{}", x_pos, window_width, window_height);

        // 快速创建主窗口，减少日志输出
        let main_window = WindowBuilder::new(
            &app,
            "main",
            WindowUrl::App("index.html".into())
        )
        .title("WY收纳边框")
        .inner_size(window_width, window_height)
        .position(x_pos, 0.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .visible(true) // 直接显示，减少步骤
        .build()
        .map_err(|e| e.to_string())?;

        // 快速设置焦点，不等待结果
        let _ = main_window.set_focus();

        Ok(())
    }
    
    pub async fn hide_main_window(window: &Window) -> Result<(), String> {
        let app = window.app_handle();

        if let Some(main_window) = app.get_window("main") {
            // 快速关闭，不等待结果
            let _ = main_window.close();
        }

        Ok(())
    }
}

// 为系统托盘提供的便捷函数
pub fn show_main_window(app: AppHandle) -> Result<(), String> {
    println!("从系统托盘显示主窗口");

    // 检查主窗口是否已存在
    if let Some(main_window) = app.get_window("main") {
        println!("主窗口已存在，显示并聚焦");
        let _ = main_window.show();
        let _ = main_window.set_focus();
        let _ = main_window.unminimize();
        return Ok(());
    }

    // 如果主窗口不存在，创建新的
    println!("创建新的主窗口");

    // 获取屏幕尺寸 - 使用逻辑像素
    let (_logical_width, logical_height, x_pos) = if let Some(arrow_window) = app.get_window("arrow") {
        if let Ok(Some(monitor)) = arrow_window.primary_monitor() {
            let size = monitor.size();
            let scale_factor = monitor.scale_factor();
            let logical_width = size.width as f64 / scale_factor;
            let logical_height = size.height as f64 / scale_factor;

            println!("主窗口屏幕信息: {}x{} (逻辑), 缩放: {}", logical_width, logical_height, scale_factor);

            (logical_width, logical_height, logical_width - 560.0)
        } else {
            println!("无法获取主显示器信息，使用默认值");
            (1920.0, 1080.0, 1360.0) // 默认值
        }
    } else {
        println!("无法获取箭头窗口，使用默认值");
        (1920.0, 1080.0, 1360.0) // 默认值
    };

    // 创建紧凑的主窗口 - 减少宽度，保持全高
    let window_width = 560.0;  // 更新宽度到560px以确保分类区域完全可见
    let window_height = logical_height; // 保持全屏高度

    println!("主窗口位置: ({}, 0), 尺寸: {}x{}", x_pos, window_width, window_height);

    // 快速创建主窗口，减少日志输出
    let main_window = WindowBuilder::new(
        &app,
        "main",
        WindowUrl::App("index.html".into())
    )
    .title("WY收纳边框")
    .inner_size(window_width, window_height)
    .position(x_pos, 0.0)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .visible(true) // 直接显示，减少步骤
    .build()
    .map_err(|e| e.to_string())?;

    // 快速设置焦点，不等待结果
    let _ = main_window.set_focus();

    Ok(())
}
