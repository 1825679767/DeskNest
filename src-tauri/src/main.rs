// Prevents additional console window on Windows, DO NOT REMOVE!!
#![windows_subsystem = "windows"]

mod config;
mod window_manager;
mod system_tray;

use tauri::{Manager, Window};
use window_manager::WindowManager;
use std::path::Path;
use base64::Engine;

#[cfg(windows)]
use std::ffi::OsStr;
#[cfg(windows)]
use std::os::windows::ffi::OsStrExt;

#[tauri::command]
async fn show_main_window(window: Window) -> Result<(), String> {
    println!("收到显示主窗口命令");
    WindowManager::show_main_window(&window).await
}

#[tauri::command]
async fn hide_main_window(window: Window) -> Result<(), String> {
    // 立即返回，不等待隐藏完成
    tokio::spawn(async move {
        let _ = WindowManager::hide_main_window(&window).await;
    });
    Ok(())
}

#[tauri::command]
async fn get_config() -> Result<config::AppConfig, String> {
    config::load_config().await
}

#[tauri::command]
async fn save_config(config: config::AppConfig) -> Result<(), String> {
    config::save_config(config).await
}

#[tauri::command]
async fn open_file_or_folder(path: String) -> Result<(), String> {
    let path_obj = Path::new(&path);

    // 检查文件是否存在
    if !path_obj.exists() {
        return Err(format!("文件或文件夹不存在: {}", path));
    }

    // 如果是目录，直接用explorer打开
    if path_obj.is_dir() {
        std::process::Command::new("explorer")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    // 对于文件，根据扩展名决定启动方式
    if let Some(extension) = path_obj.extension() {
        let ext = extension.to_string_lossy().to_lowercase();

        match ext.as_str() {
            "bat" | "cmd" => {
                // 对于批处理文件，需要设置正确的工作目录
                if let Some(parent_dir) = path_obj.parent() {
                    println!("启动批处理文件: {} (工作目录: {})", path, parent_dir.display());
                    std::process::Command::new("cmd")
                        .args(&["/C", &path])
                        .current_dir(parent_dir)
                        .spawn()
                        .map_err(|e| format!("启动批处理文件失败: {}", e))?;
                } else {
                    return Err("无法确定批处理文件的目录".to_string());
                }
            },
            "ps1" => {
                // 对于PowerShell脚本
                if let Some(parent_dir) = path_obj.parent() {
                    println!("启动PowerShell脚本: {} (工作目录: {})", path, parent_dir.display());
                    std::process::Command::new("powershell")
                        .args(&["-ExecutionPolicy", "Bypass", "-File", &path])
                        .current_dir(parent_dir)
                        .spawn()
                        .map_err(|e| format!("启动PowerShell脚本失败: {}", e))?;
                } else {
                    return Err("无法确定PowerShell脚本的目录".to_string());
                }
            },
            _ => {
                // 对于其他文件类型，使用explorer打开（会调用默认程序）
                std::process::Command::new("explorer")
                    .arg(&path)
                    .spawn()
                    .map_err(|e| e.to_string())?;
            }
        }
    } else {
        // 没有扩展名的文件，尝试直接执行
        std::process::Command::new(&path)
            .spawn()
            .map_err(|e| format!("启动文件失败: {}", e))?;
    }

    Ok(())
}

#[tauri::command]
async fn select_file() -> Result<Option<String>, String> {
    use tauri::api::dialog::blocking::FileDialogBuilder;

    let result = FileDialogBuilder::new()
        .set_title("选择文件")
        .pick_file();

    match result {
        Some(path) => Ok(Some(path.to_string_lossy().to_string())),
        None => Ok(None)
    }
}

#[tauri::command]
async fn select_folder() -> Result<Option<String>, String> {
    use tauri::api::dialog::blocking::FileDialogBuilder;

    let result = FileDialogBuilder::new()
        .set_title("选择文件夹")
        .pick_folder();

    match result {
        Some(path) => Ok(Some(path.to_string_lossy().to_string())),
        None => Ok(None)
    }
}

#[cfg(windows)]
fn extract_file_icon_base64(file_path: &str) -> Option<String> {
    use std::ptr;
    use winapi::um::shellapi::ExtractIconW;
    use winapi::um::winuser::{GetIconInfo, DestroyIcon, ICONINFO};
    use winapi::um::wingdi::{GetDIBits, BITMAPINFOHEADER, BITMAPINFO, DIB_RGB_COLORS, CreateCompatibleDC, SelectObject, DeleteDC, GetObjectW, BITMAP};
    use winapi::um::winuser::{GetDC, ReleaseDC};
    use winapi::shared::windef::{HICON, HBITMAP, HDC};

    // 检查文件是否存在
    if !std::path::Path::new(file_path).exists() {
        return None;
    }

    // 处理可执行文件和脚本文件
    let path = std::path::Path::new(file_path);
    if let Some(ext) = path.extension() {
        let ext_str = ext.to_string_lossy().to_lowercase();
        // 扩展支持的文件类型
        let supported_types = ["exe", "msi", "lnk", "bat", "cmd", "ps1", "vbs", "js", "py"];
        if !supported_types.contains(&ext_str.as_str()) {
            return None;
        }
    } else {
        return None;
    }

    // 使用安全的方式进行图标提取
    let result = std::panic::catch_unwind(|| {
        unsafe {
            // 将路径转换为宽字符
            let wide_path: Vec<u16> = OsStr::new(file_path)
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();

            // 提取大图标 (32x32)
            let hicon = ExtractIconW(ptr::null_mut(), wide_path.as_ptr(), 0);
            if hicon.is_null() || hicon as isize == 1 {
                return None;
            }

            // 获取图标信息
            let mut icon_info: ICONINFO = std::mem::zeroed();
            if GetIconInfo(hicon, &mut icon_info) == 0 {
                DestroyIcon(hicon);
                return None;
            }

            // 获取位图信息
            let mut bitmap: BITMAP = std::mem::zeroed();
            if GetObjectW(
                icon_info.hbmColor as *mut _,
                std::mem::size_of::<BITMAP>() as i32,
                &mut bitmap as *mut _ as *mut _,
            ) == 0 {
                DestroyIcon(hicon);
                return None;
            }

            // 创建设备上下文
            let hdc = GetDC(ptr::null_mut());
            let mem_dc = CreateCompatibleDC(hdc);

            // 选择位图
            let old_bitmap = SelectObject(mem_dc, icon_info.hbmColor as *mut _);

            // 准备位图信息
            let mut bmi: BITMAPINFO = std::mem::zeroed();
            bmi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            bmi.bmiHeader.biWidth = bitmap.bmWidth;
            bmi.bmiHeader.biHeight = -bitmap.bmHeight; // 负值表示从上到下
            bmi.bmiHeader.biPlanes = 1;
            bmi.bmiHeader.biBitCount = 32;
            bmi.bmiHeader.biCompression = 0; // BI_RGB

            // 计算数据大小
            let width = bitmap.bmWidth as usize;
            let height = bitmap.bmHeight as usize;
            let mut buffer: Vec<u8> = vec![0; width * height * 4];

            // 获取位图数据
            let result = GetDIBits(
                mem_dc,
                icon_info.hbmColor,
                0,
                height as u32,
                buffer.as_mut_ptr() as *mut _,
                &mut bmi,
                DIB_RGB_COLORS,
            );

            // 清理资源
            SelectObject(mem_dc, old_bitmap);
            DeleteDC(mem_dc);
            ReleaseDC(ptr::null_mut(), hdc);
            DestroyIcon(hicon);

            if result == 0 {
                return None;
            }

            // 转换BGRA到RGBA
            for i in (0..buffer.len()).step_by(4) {
                buffer.swap(i, i + 2); // 交换B和R
            }

            // 创建图像并转换为PNG
            if let Some(img) = image::RgbaImage::from_raw(width as u32, height as u32, buffer) {
                let mut png_data = Vec::new();
                let mut cursor = std::io::Cursor::new(&mut png_data);

                if image::DynamicImage::ImageRgba8(img)
                    .write_to(&mut cursor, image::ImageFormat::Png)
                    .is_ok()
                {
                    let base64_data = base64::engine::general_purpose::STANDARD.encode(&png_data);
                    return Some(format!("data:image/png;base64,{}", base64_data));
                }
            }

            None
        }
    });

    match result {
        Ok(icon_result) => icon_result,
        Err(_) => None
    }
}



#[cfg(not(windows))]
fn extract_file_icon_base64(_file_path: &str) -> Option<String> {
    // 非Windows平台暂不支持
    None
}

#[tauri::command]
async fn is_directory(path: String) -> Result<bool, String> {
    let path = std::path::Path::new(&path);
    Ok(path.is_dir())
}

#[tauri::command]
async fn get_file_icon(file_path: String) -> Result<Option<String>, String> {
    // 添加全局错误处理
    let result = std::panic::catch_unwind(|| {
        let path = Path::new(&file_path);

        // 检查路径是否有效
        if !path.exists() {
            return None;
        }

        // 对支持的文件类型尝试提取图标
        if let Some(ext) = path.extension() {
            let ext_str = ext.to_string_lossy().to_lowercase();
            let supported_types = ["exe", "msi", "bat", "cmd", "ps1", "vbs", "js", "py"];
            if supported_types.contains(&ext_str.as_str()) {
                // 使用真实的图标提取
                return extract_file_icon_base64(&file_path);
            }
        }

        None
    });

    match result {
        Ok(icon_result) => Ok(icon_result),
        Err(_) => Ok(None)
    }
}

#[tauri::command]
async fn backup_config() -> Result<(), String> {
    config::backup_config().await
}

#[tauri::command]
async fn restore_config() -> Result<config::AppConfig, String> {
    config::restore_config_from_backup().await
}

#[tauri::command]
async fn reposition_arrow(window: tauri::Window) -> Result<(), String> {
    // 重新获取屏幕尺寸并设置箭头位置
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let size = monitor.size();
        let scale_factor = monitor.scale_factor();

        let logical_width = size.width as f64 / scale_factor;
        let logical_height = size.height as f64 / scale_factor;

        let arrow_x = logical_width - 15.0;
        let arrow_y = (logical_height / 2.0) - 50.0;

        window.set_position(tauri::Position::Logical(tauri::LogicalPosition {
            x: arrow_x,
            y: arrow_y,
        })).map_err(|e| e.to_string())?;

        println!("箭头重新定位到: ({}, {})", arrow_x, arrow_y);
    }

    Ok(())
}

fn main() {
    // 创建系统托盘
    let system_tray = system_tray::create_system_tray();

    tauri::Builder::default()
        .system_tray(system_tray)
        .on_system_tray_event(system_tray::handle_system_tray_event)
        .setup(|app| {
            // 初始化开机启动状态
            system_tray::init_auto_start_state();

            let window = app.get_window("arrow").unwrap();

            // 获取屏幕尺寸并设置箭头窗口位置
            if let Ok(Some(monitor)) = window.primary_monitor() {
                let size = monitor.size();
                let scale_factor = monitor.scale_factor();

                // 使用逻辑像素计算，自动处理 DPI 缩放
                let logical_width = size.width as f64 / scale_factor;
                let logical_height = size.height as f64 / scale_factor;

                println!("屏幕信息: {}x{} (物理), {}x{} (逻辑), 缩放: {}",
                    size.width, size.height, logical_width, logical_height, scale_factor);

                // 设置箭头窗口位置到屏幕右侧边缘，使用逻辑坐标
                let arrow_x = logical_width - 15.0; // 箭头宽度30，露出15像素
                let arrow_y = (logical_height / 2.0) - 50.0; // 垂直居中

                let _ = window.set_position(tauri::Position::Logical(tauri::LogicalPosition {
                    x: arrow_x,
                    y: arrow_y,
                }));

                println!("箭头位置设置为: ({}, {})", arrow_x, arrow_y);
            } else {
                println!("无法获取主显示器信息，使用默认位置");
                // 备用位置 - 使用逻辑坐标
                let _ = window.set_position(tauri::Position::Logical(tauri::LogicalPosition {
                    x: 1905.0,
                    y: 300.0,
                }));
            }

            // 确保箭头窗口始终在最顶层且可交互
            let _ = window.set_always_on_top(true);
            let _ = window.set_ignore_cursor_events(false);
            let _ = window.show();

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            show_main_window,
            hide_main_window,
            get_config,
            save_config,
            open_file_or_folder,
            select_file,
            select_folder,
            get_file_icon,
            is_directory,
            backup_config,
            restore_config,
            reposition_arrow
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
