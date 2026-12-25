// Ghi TRACKASIA_KEY (từ file .env hoặc biến môi trường) vào config.js cho trang đọc
import { existsSync, writeFileSync } from "node:fs";

if (!process.env.TRACKASIA_KEY && existsSync(".env")) process.loadEnvFile(".env");
const key = (process.env.TRACKASIA_KEY || "").trim();
writeFileSync("config.js", `window.TRACKASIA_KEY = ${JSON.stringify(key)};\n`);
console.log(key ? "Đã tạo config.js có key." : "Đã tạo config.js không có key: trang chỉ dùng dịch vụ miễn phí.");
