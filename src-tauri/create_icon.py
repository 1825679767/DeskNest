#!/usr/bin/env python3
"""
创建一个简单的 ICO 图标文件
"""
import struct

def create_simple_ico():
    # 创建一个简单的 16x16 像素的 ICO 文件
    # ICO 文件头
    ico_header = struct.pack('<HHH', 0, 1, 1)  # 保留字段, 类型(1=ICO), 图像数量
    
    # 图像目录条目
    width = 16
    height = 16
    colors = 0  # 0 表示 256 色或更多
    reserved = 0
    planes = 1
    bit_count = 32  # 32位 RGBA
    size_in_bytes = 40 + (width * height * 4)  # DIB 头 + 像素数据
    offset = 6 + 16  # 文件头 + 目录条目
    
    dir_entry = struct.pack('<BBBBHHLL', 
                           width, height, colors, reserved,
                           planes, bit_count, size_in_bytes, offset)
    
    # DIB 头 (BITMAPINFOHEADER)
    dib_header = struct.pack('<LLLHHLLLLLL',
                            40,  # 头大小
                            width,  # 宽度
                            height * 2,  # 高度 * 2 (包含掩码)
                            1,  # 平面数
                            bit_count,  # 位深度
                            0,  # 压缩
                            0,  # 图像大小
                            0,  # X 像素每米
                            0,  # Y 像素每米
                            0,  # 使用的颜色
                            0)  # 重要颜色
    
    # 创建像素数据 (蓝色正方形)
    pixels = []
    for y in range(height):
        for x in range(width):
            # BGRA 格式
            if 4 <= x <= 11 and 4 <= y <= 11:
                # 蓝色区域
                pixels.extend([255, 100, 50, 255])  # B, G, R, A
            else:
                # 透明区域
                pixels.extend([0, 0, 0, 0])
    
    # 掩码 (全部为0，因为我们使用 alpha 通道)
    mask = [0] * (width * height // 8)
    
    # 组合所有数据
    ico_data = ico_header + dir_entry + dib_header + bytes(pixels) + bytes(mask)
    
    return ico_data

if __name__ == "__main__":
    ico_data = create_simple_ico()
    with open("icons/icon.ico", "wb") as f:
        f.write(ico_data)
    print("Created icons/icon.ico")
