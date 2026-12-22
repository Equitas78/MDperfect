// Prevents an extra Windows console window in release builds of MD-Perfect.exe.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    md_perfect_desktop_lib::run()
}
