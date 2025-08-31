use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tokio::fs;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShortcutItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub icon: Option<String>,
    pub category_id: String,
    pub position: (i32, i32), // 在网格中的位置
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Category {
    pub id: String,
    pub name: String,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub categories: Vec<Category>,
    pub shortcuts: Vec<ShortcutItem>,
    pub grid_size: (i32, i32), // 网格大小 (列数, 行数)
    pub window_settings: WindowSettings,
    pub current_category: Option<String>, // 当前选中的分类ID
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowSettings {
    pub arrow_position: (i32, i32),
    pub main_window_width: i32,
    pub auto_hide_delay: u64, // 毫秒
    pub always_on_top: bool,
    pub transparent_background: bool,
    pub animation_enabled: bool,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            categories: vec![
                Category {
                    id: "default".to_string(),
                    name: "默认分类".to_string(),
                    color: Some("#3498db".to_string()),
                },
            ],
            shortcuts: vec![],
            grid_size: (8, 6), // 8列6行
            window_settings: WindowSettings {
                arrow_position: (1890, 300),
                main_window_width: 800,
                auto_hide_delay: 2000,
                always_on_top: true,
                transparent_background: true,
                animation_enabled: true,
            },
            current_category: Some("default".to_string()), // 默认选中默认分类
        }
    }
}

fn get_config_path() -> Result<PathBuf, String> {
    let config_dir = dirs::config_dir()
        .ok_or("无法获取配置目录")?
        .join("DeskNest");
    
    std::fs::create_dir_all(&config_dir)
        .map_err(|e| format!("创建配置目录失败: {}", e))?;
    
    Ok(config_dir.join("config.json"))
}

pub async fn load_config() -> Result<AppConfig, String> {
    let config_path = get_config_path()?;
    
    if !config_path.exists() {
        let default_config = AppConfig::default();
        save_config(default_config.clone()).await?;
        return Ok(default_config);
    }
    
    let content = fs::read_to_string(&config_path).await
        .map_err(|e| format!("读取配置文件失败: {}", e))?;
    
    serde_json::from_str(&content)
        .map_err(|e| format!("解析配置文件失败: {}", e))
}

pub async fn save_config(config: AppConfig) -> Result<(), String> {
    let config_path = get_config_path()?;

    // 创建备份
    if config_path.exists() {
        let backup_path = config_path.with_extension("json.bak");
        if let Err(e) = fs::copy(&config_path, &backup_path).await {
            eprintln!("创建配置备份失败: {}", e);
        }
    }

    let content = serde_json::to_string_pretty(&config)
        .map_err(|e| format!("序列化配置失败: {}", e))?;

    fs::write(&config_path, content).await
        .map_err(|e| format!("保存配置文件失败: {}", e))
}

pub async fn backup_config() -> Result<(), String> {
    let config_path = get_config_path()?;
    if !config_path.exists() {
        return Err("配置文件不存在".to_string());
    }

    let timestamp = chrono::Utc::now().format("%Y%m%d_%H%M%S");
    let backup_path = config_path.with_file_name(format!("config_backup_{}.json", timestamp));

    fs::copy(&config_path, &backup_path).await
        .map_err(|e| format!("备份配置失败: {}", e))?;

    Ok(())
}

pub async fn restore_config_from_backup() -> Result<AppConfig, String> {
    let config_path = get_config_path()?;
    let backup_path = config_path.with_extension("json.bak");

    if !backup_path.exists() {
        return Err("备份文件不存在".to_string());
    }

    let content = fs::read_to_string(&backup_path).await
        .map_err(|e| format!("读取备份文件失败: {}", e))?;

    serde_json::from_str(&content)
        .map_err(|e| format!("解析备份文件失败: {}", e))
}
