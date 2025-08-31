use tauri::{
    AppHandle, CustomMenuItem, Manager, SystemTray, SystemTrayEvent, SystemTrayMenu,
    SystemTrayMenuItem,
};
use std::sync::Mutex;

// 全局状态管理开机启动状态
static AUTO_START_ENABLED: Mutex<bool> = Mutex::new(false);

pub fn create_system_tray() -> SystemTray {
    // 创建托盘菜单项
    let auto_start = CustomMenuItem::new("auto_start".to_string(), "开机启动");
    let about = CustomMenuItem::new("about".to_string(), "关于");
    let quit = CustomMenuItem::new("quit".to_string(), "退出");

    // 创建托盘菜单
    let tray_menu = SystemTrayMenu::new()
        .add_item(auto_start)
        .add_native_item(SystemTrayMenuItem::Separator)
        .add_item(about)
        .add_native_item(SystemTrayMenuItem::Separator)
        .add_item(quit);

    // 创建系统托盘
    SystemTray::new().with_menu(tray_menu)
}

pub fn handle_system_tray_event(app: &AppHandle, event: SystemTrayEvent) {
    match event {
        SystemTrayEvent::LeftClick {
            position: _,
            size: _,
            ..
        } => {
            // 左键点击显示主窗口
            show_main_window(app);
        }
        SystemTrayEvent::RightClick {
            position: _,
            size: _,
            ..
        } => {
            // 右键点击显示菜单（由系统自动处理）
        }
        SystemTrayEvent::DoubleClick {
            position: _,
            size: _,
            ..
        } => {
            // 双击显示主窗口
            show_main_window(app);
        }
        SystemTrayEvent::MenuItemClick { id, .. } => {
            match id.as_str() {
                "auto_start" => {
                    toggle_auto_start(app);
                }
                "about" => {
                    show_about_dialog(app);
                }
                "quit" => {
                    quit_application(app);
                }
                _ => {}
            }
        }
        _ => {}
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.unminimize();
    } else {
        // 如果主窗口不存在，创建新的
        if let Err(e) = crate::window_manager::show_main_window(app.clone()) {
            eprintln!("创建主窗口失败: {}", e);
        }
    }
}

fn toggle_auto_start(app: &AppHandle) {
    let current_state = {
        let state = AUTO_START_ENABLED.lock().unwrap();
        *state
    };
    
    let new_state = !current_state;
    
    // 设置开机启动
    if let Err(e) = set_auto_start(new_state) {
        eprintln!("设置开机启动失败: {}", e);
        return;
    }
    
    // 更新状态
    {
        let mut state = AUTO_START_ENABLED.lock().unwrap();
        *state = new_state;
    }
    
    // 更新托盘菜单
    update_tray_menu(app);
    
    // 显示通知
    let message = if new_state {
        "已启用开机启动"
    } else {
        "已禁用开机启动"
    };
    
    println!("{}", message);
}

fn update_tray_menu(app: &AppHandle) {
    let auto_start_enabled = {
        let state = AUTO_START_ENABLED.lock().unwrap();
        *state
    };
    
    let auto_start_text = if auto_start_enabled {
        "✓ 开机启动"
    } else {
        "开机启动"
    };
    
    let auto_start = CustomMenuItem::new("auto_start".to_string(), auto_start_text);
    let about = CustomMenuItem::new("about".to_string(), "关于");
    let quit = CustomMenuItem::new("quit".to_string(), "退出");

    let tray_menu = SystemTrayMenu::new()
        .add_item(auto_start)
        .add_native_item(SystemTrayMenuItem::Separator)
        .add_item(about)
        .add_native_item(SystemTrayMenuItem::Separator)
        .add_item(quit);

    if let Err(e) = app.tray_handle().set_menu(tray_menu) {
        eprintln!("更新托盘菜单失败: {}", e);
    }
}

fn show_about_dialog(app: &AppHandle) {
    let version = app.package_info().version.to_string();
    let message = format!(
        "WY收纳边框 v{}\n\n一个现代化的桌面应用收纳工具\n\n© 2024 WY收纳边框",
        version
    );
    
    // 这里可以显示一个简单的对话框或者创建一个关于窗口
    println!("关于 WY收纳边框: {}", message);
    
    // 如果需要，可以创建一个专门的关于窗口
    // create_about_window(app, &message);
}

fn quit_application(app: &AppHandle) {
    println!("正在退出应用程序...");
    app.exit(0);
}

#[cfg(target_os = "windows")]
fn set_auto_start(enable: bool) -> Result<(), Box<dyn std::error::Error>> {
    use std::process::Command;
    use std::env;
    
    let app_name = "WY收纳边框";
    let exe_path = env::current_exe()?;
    let exe_path_str = exe_path.to_string_lossy();
    
    if enable {
        // 添加到注册表
        let output = Command::new("reg")
            .args(&[
                "add",
                "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                app_name,
                "/t",
                "REG_SZ",
                "/d",
                &format!("\"{}\"", exe_path_str),
                "/f"
            ])
            .output()?;
            
        if !output.status.success() {
            return Err(format!("注册表添加失败: {}", String::from_utf8_lossy(&output.stderr)).into());
        }
    } else {
        // 从注册表删除
        let output = Command::new("reg")
            .args(&[
                "delete",
                "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                app_name,
                "/f"
            ])
            .output()?;
            
        if !output.status.success() {
            // 删除失败可能是因为项不存在，这是正常的
            println!("注册表删除警告: {}", String::from_utf8_lossy(&output.stderr));
        }
    }
    
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn set_auto_start(_enable: bool) -> Result<(), Box<dyn std::error::Error>> {
    // 非Windows系统的实现
    Ok(())
}

// 初始化时检查开机启动状态
pub fn init_auto_start_state() {
    let enabled = check_auto_start_enabled();
    {
        let mut state = AUTO_START_ENABLED.lock().unwrap();
        *state = enabled;
    }
}

#[cfg(target_os = "windows")]
fn check_auto_start_enabled() -> bool {
    use std::process::Command;
    
    let app_name = "WY收纳边框";
    let output = Command::new("reg")
        .args(&[
            "query",
            "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            "/v",
            app_name
        ])
        .output();
        
    match output {
        Ok(output) => output.status.success(),
        Err(_) => false,
    }
}

#[cfg(not(target_os = "windows"))]
fn check_auto_start_enabled() -> bool {
    false
}
