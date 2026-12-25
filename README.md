# Tối ưu lộ trình

Nhập tối đa 10 địa điểm, trang tính thứ tự đi tốt nhất rồi mở Google Maps để chỉ đường. Chỉ có HTML, CSS và JavaScript. Dùng được ngay, không cần API key hay thẻ.

## Đưa lên GitHub Pages

1. Tạo repository trên GitHub rồi đẩy cả thư mục này lên nhánh `main`.
2. Vào **Settings > Secrets and variables > Actions > New repository secret**. Tên: `TRACKASIA_KEY`, giá trị: key của bạn. Bỏ qua bước này nếu không dùng TrackAsia.
3. Vào **Settings > Pages > Source**, chọn **GitHub Actions**.
4. Vào **Actions > Deploy > Run workflow**. Từ sau đó, mỗi lần đẩy code lên `main` trang tự cập nhật. Đổi secret thì chạy lại workflow.

Trang có địa chỉ `https://TEN-GITHUB.github.io/TEN-REPO/`.

## Chạy trên máy với key

1. Mở file `.env` (chép từ `.env.example` nếu chưa có) và điền `TRACKASIA_KEY=key-cua-ban`.
2. Chạy `node build.mjs` để tạo `config.js`, rồi tải lại trang.

## Khi không tìm thấy địa điểm

Dữ liệu tìm kiếm là OpenStreetMap nên có thể thiếu số nhà hoặc cửa hàng nhỏ. Cách nhanh nhất là nhấn giữ trên bản đồ (máy tính: bấm chuột phải) để ghim điểm. Hoặc lấy tọa độ từ Google Maps rồi dán vào ô tìm kiếm:

- Máy tính: bấm chuột phải vào địa điểm, bấm vào dòng tọa độ để sao chép.
- Điện thoại: nhấn giữ trên bản đồ để thả ghim, rồi sao chép tọa độ.

Cũng có thể dán link đầy đủ của địa điểm (`google.com/maps/place/...`). Link rút gọn `maps.app.goo.gl` không đọc được.

## Lưu địa điểm

Bấm ngôi sao cạnh một địa điểm, đặt tên và chọn biểu tượng. Địa điểm đã lưu hiện thành thẻ ngay dưới thanh tìm kiếm, và hiện trước trong kết quả khi bạn gõ tên. Danh sách nằm trong trình duyệt của từng thiết bị, và mất nếu xóa dữ liệu trình duyệt.

## Vị trí hiện tại

Bấm nút định vị tròn trên bản đồ và cho phép trình duyệt xem vị trí. Vị trí này trở thành điểm xuất phát và không tự cập nhật khi bạn di chuyển; bấm lại để lấy vị trí mới. Máy tính không có GPS nên có thể lệch xa.

## Kết quả tối ưu theo nghĩa nào

Thuật toán (Held-Karp) luôn tìm ra thứ tự có tổng nhỏ nhất theo thời gian và khoảng cách đường bộ của OpenStreetMap. Số liệu không tính kẹt xe và có thể khác với Google Maps. "Ít km nhất" dùng số km của tuyến được đề xuất giữa hai điểm.

## TrackAsia (không bắt buộc)

`.env` và `config.js` đã nằm trong `.gitignore` nên không bị đẩy lên GitHub. Tuy vậy, trang chạy hoàn toàn trong trình duyệt nên key vẫn có trong `config.js` của trang đã lên mạng, và người biết cách soi sẽ lấy được. Nếu trang quản lý key (nút **Bảo mật**) cho giới hạn tên miền, hãy điền `TEN-GITHUB.github.io`. Đừng bật tự động nạp tiền.

- Bản đồ nền: 0đ (dưới 200.000 lượt).
- Tìm địa điểm: 15đ mỗi lượt, chỉ khi bấm **Tìm bằng TrackAsia** ở cuối danh sách kết quả.
- Sắp xếp lộ trình không dùng TrackAsia nên không tốn tiền.

Giá theo bảng của TrackAsia, 12/2026.

## Dịch vụ sử dụng

| Việc | Dịch vụ |
|---|---|
| Gợi ý khi đang gõ | Photon (komoot) |
| Tìm khi bấm nút Tìm hoặc Enter | Nominatim, theo [quy định sử dụng](https://operations.osmfoundation.org/policies/nominatim/): tối đa 1 lượt/giây, không tự gợi ý khi gõ |
| Thời gian, khoảng cách, đường vẽ trên bản đồ | Valhalla (FOSSGIS) |
| Ảnh bản đồ | OpenStreetMap, hiển thị bằng Leaflet |
| Dự phòng, hoặc các điểm cách nhau trên 100 km | OSRM, chỉ có dữ liệu ô tô |

Đây là các máy chủ cộng đồng, phù hợp dùng cá nhân, không có cam kết luôn hoạt động. Các địa điểm bạn nhập được gửi tới các máy chủ này để tính toán.
