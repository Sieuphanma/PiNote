# PiNote — Bảng viết điện tử & Vở ghi chú Toán/STEM (Offline-First PWA)

Ứng dụng ghi chú, bảng viết tay kỹ thuật số và công cụ hỗ trợ giảng dạy Toán/STEM đa nền tảng (Windows, macOS, Linux, iPadOS, Android), hoạt động **100% cục bộ không cần server**.

## Tính năng chính

1. **Bảng viết tay chuyên nghiệp**
   - Viết vẽ mượt bằng chuột, màn hình cảm ứng, bút Stylus/Wacom/Apple Pencil (`PointerEvent` + `getCoalescedEvents`, cảm biến lực nhấn & vận tốc).
   - Chống tì tay (**Palm Rejection / PEN Only**), chạm **2 ngón để Undo**, **3 ngón để Redo**, kéo 2 ngón để phóng to/thu nhỏ.
   - Bút mực, bút bi, bút phấn (cho bảng xanh/đen), bút dạ quang, bút Laser tự mờ, tẩy theo nét, khoanh chọn **Lasso** (di chuyển/đổi màu/nhân bản/xóa), hình học 2D (Shift khóa góc/tỉ lệ), thước kẻ ảo, chèn chữ + công thức Toán **LaTeX** (`$...$`) hiển thị bằng KaTeX ngoại tuyến, dán ảnh nhanh `Ctrl+V`.
2. **17 Mẫu giấy học đường chuẩn Việt Nam & STEM**
   - Vở kẻ ngang lề đỏ, ô ly tiểu học 4 ô, ô vuông 5mm, giấy thi có cột nháp, Cornell, hệ trục Oxy, lưới Isometric 3D, giấy đồ thị kỹ thuật, chấm bi, giấy kem chống mỏi mắt, bảng xanh phấn trắng, bảng đen, bảng tối ô lưới.
3. **Chữa đề PDF chia đôi màn hình (Split PDF)**
   - Mở file PDF dung lượng lớn hoàn toàn ngoại tuyến (`pdfjs-dist` worker đóng gói cục bộ).
   - Kéo thanh chia tỉ lệ màn hình, **khoanh cắt câu hỏi** độ nét cao dán thẳng sang bảng viết, hoặc đặt cả trang PDF làm nền trang viết.
4. **Bộ công cụ Toán học & STEM ngoại tuyến**
   - **Hình học 3D & Hệ trục Oxyz:** 12 khối chuẩn SGK (chóp `S.ABC`, `S.ABCD`, `SA ⊥ đáy`, lăng trụ đứng/xiên, lập phương, hình hộp, nón, trụ, mặt cầu, Oxyz), xoay 360°, **tự động phân biệt nét khuất (nét đứt) / nét liền**, thêm trung điểm/nét phụ/tọa độ điểm Oxyz.
   - **Đọc đề Toán tiếng Việt → Tự dựng hình (Offline):** Dán đề bài tiếng Việt để tự động nhận diện hình khối, đường cao, trung điểm, trọng tâm, tọa độ Oxyz và mặt cầu mà không cần server hay mạng.
   - **Đồ thị hàm số & Tích phân:** Vẽ nhiều hàm số, tự động chấm cực trị, đường tiệm cận đứng/ngang, tô màu & tính giá trị miền tích phân.
   - **Bảng biến thiên & Bảng xét dấu:** Có sẵn 5 mẫu nhanh (bậc 2, bậc 3, trùng phương, phân thức có TCĐ, xét dấu), chỉnh sửa linh hoạt từng cột.
   - **Máy tính nổi:** Máy tính khoa học (DEG/RAD), giải phương trình bậc 2, tính tích vô hướng / tích có hướng / góc giữa 2 vectơ Oxyz.
5. **Giảng dạy & Lưu trữ ngoại tuyến**
   - **Chế độ trình chiếu (F5):** Toàn màn hình gọn gàng kèm thanh dock nổi (Bút, Laser, Tẩy, chuyển trang).
   - **Quay video bài giảng (Offline):** Ghi hình toàn màn hình/tab hoặc riêng bảng viết kèm micro, tải trực tiếp file `.webm`.
   - **Lưu cục bộ IndexedDB** + Xuất ảnh **PNG**, Xuất **PDF nhiều trang**, Sao lưu & Khôi phục thư viện qua file di động `.pinote`.

## Cách chạy & sử dụng trên mọi máy

```bash
# 1. Cài đặt thư viện (chỉ cần chạy lần đầu)
npm install

# 2. Chạy chế độ phát triển
npm run dev

# 3. Build bản hoàn chỉnh (PWA hoạt động 100% offline)
npm run build
npm run preview
```

Sau khi mở trên trình duyệt (Chrome, Edge, Safari, Firefox), bạn có thể nhấn nút **"Cài ứng dụng"** (hoặc *Add to Home Screen* trên iPad/Android) để cài đặt như một phần mềm độc lập chạy hoàn toàn không cần Internet.
