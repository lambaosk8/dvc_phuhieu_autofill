# DVC Phù hiệu Autofill

Chrome extension (Manifest V3): copy **1 dòng** trong Excel → bấm **Fill** → điền vào form Dịch vụ công.

- Thứ tự cột Excel **cố định**, khai báo trong `mappings/*.json`.
- Chỉ điền form, **không tự nộp**. Đăng nhập VNeID / CAPTCHA người dùng tự làm.
- Dữ liệu không rời khỏi máy (không có server, không gọi API ngoài).

## Cài đặt

1. Clone repo.
2. Chrome → `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục repo.
3. (Tuỳ chọn) `chrome://extensions/shortcuts` để đổi phím tắt (mặc định `Alt+Shift+F`).

## Sử dụng

1. Mở form thủ tục trên Dịch vụ công.
2. Trong Excel, chọn **cả dòng** cần fill (từ cột đầu tiên) → `Ctrl+C`.
3. Bấm icon extension (hoặc `Alt+Shift+F`) → xem preview → **Fill**.
4. Ô fill được viền xanh, ô lỗi viền đỏ. Kiểm tra rồi tự bấm Nộp.

## Mapping

`mappings/index.json` chọn file mapping theo URL (regex):

```json
[{ "file": "cap-phu-hieu.json", "match": "dichvucong\\.gov\\.vn" }]
```

Mỗi file mapping: `fields[i]` ứng với **cột thứ i** trong Excel.

```json
{ "col": "Phường/Xã", "type": "select", "find": { "label": "Phường/Xã" }, "timeout": 8000 }
```

| Thuộc tính | Ý nghĩa |
|---|---|
| `col` | Tên cột (chỉ để hiển thị) |
| `type` | `text` (mặc định), `date`, `select`, `combobox`, `radio`, `checkbox`, `skip` |
| `find` | Một trong: `selector`, `id`, `name`, `formcontrolname`, `label` (text của label, không phân biệt dấu/hoa thường) |
| `timeout` | ms chờ option xuất hiện (select phụ thuộc như tỉnh → xã). Mặc định 5000 |
| `waitField` | `true` nếu chính ô đó render muộn |
| `delayAfter` | ms nghỉ sau khi fill ô này |
| `combobox` | Cho dropdown tự dựng: `{ trigger, search, option, container }` (CSS selector) |
| `fuzzy` | `false` để tắt khớp gần đúng cho select |

Select khớp theo text, bỏ dấu và bỏ tiền tố hành chính ("TP.", "Thành phố", "Tỉnh", "Phường", "Xã"...), nên `TP. Hồ Chí Minh` khớp `Thành phố Hồ Chí Minh`.

Ưu tiên `name`/`id`/`formcontrolname` (ổn định); `label` dùng khi ô không có thuộc tính rõ ràng.

### Lấy selector trên form thật

DevTools → chuột phải ô → Inspect → xem `name`, `id`, `formcontrolname`. Nếu là dropdown tự dựng (`ng-select`, `select2`...), dùng `type: "combobox"`.

> ⚠️ `mappings/cap-phu-hieu.json` hiện là **mẫu**, label là phỏng đoán — cần đối chiếu form thật.

## Test

```bash
pip install playwright && playwright install chromium
python3 test/run_test.py
```

Chạy `src/filler.js` trên `test/form.html` (form giả lập có select tỉnh → xã load chậm).

## Cấu trúc

```
manifest.json
src/popup.html, popup.js   # đọc clipboard, preview, nút Fill, báo kết quả
src/tsv.js                 # parse dòng Excel (xử lý ô có xuống dòng/ngoặc kép)
src/filler.js              # inject vào trang: tìm ô, set value + dispatch event, chờ dropdown
mappings/                  # mỗi thủ tục 1 file
test/                      # form giả lập + test Playwright
```
