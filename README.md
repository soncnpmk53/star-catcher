# Hứng Sao (Star Catcher): game cho YouTube Playables

Game HTML5 thuần: không thư viện, không file ảnh hay âm thanh, tổng dung lượng khoảng 50 KB.
Đồ hoạ được vẽ bằng Canvas (vẽ sẵn vào canvas phụ cho nhanh), âm thanh tổng hợp bằng Web Audio.

## Chạy thử ở máy

```bash
cd ~/Desktop/youtube-playable-game
python3 -m http.server 8080
# http://localhost:8080          (tiếng Việt)
# http://localhost:8080/?lang=en (tiếng Anh)
```

Chạy ở máy thì SDK của YouTube không làm gì, nên game dùng bản SDK giả: kỷ lục lưu vào localStorage.
Trong Playables thật, game dùng cloud save của YouTube.

## Cách chơi

Kéo ngón tay, rê chuột hoặc dùng ← → (A/D) để di chuyển lọ. Space/Enter để bắt đầu.

| Vật phẩm | Hiệu ứng |
|---|---|
| Sao xanh | +1 điểm |
| Sao vàng | +5 điểm |
| Tim (khi thiếu mạng) | +1 mạng |
| Bom | −1 mạng, mất chuỗi; nổ tung, mọi vật văng ra, dừng 1.2 giây rồi chơi tiếp |

Chuỗi (combo): cứ hứng liên tiếp 8 sao thì hệ số tăng thêm 1, tối đa ×5. Để rơi một ngôi sao là mất chuỗi.

## Đối chiếu yêu cầu chứng nhận Playables

| Yêu cầu (MUST) | Trạng thái |
|---|---|
| Nạp SDK trước code game | ✅ `index.html` |
| `firstFrameReady` khi hiện màn hình tải; `gameReady` chỉ khi đã chơi được | ✅ |
| Cloud save: chờ `loadData` xong mới `saveData`; đọc được save phiên bản cũ | ✅ `parseSave` đọc được cả v1 lẫn v2 |
| Không lưu tiến trình bằng cách khác | ✅ localStorage chỉ dùng ở bản SDK giả khi chạy ngoài Playables |
| `sendScore` khớp kỷ lục trong save | ✅ |
| Âm thanh theo `isAudioEnabled` / `onAudioEnabledChange`; không có nút tắt tiếng riêng | ✅ |
| `onPause`: dừng vòng lặp, render, âm thanh, input; lưu tiến trình | ✅ |
| Không dùng Page Visibility API | ✅ |
| Không dùng `navigator.language` (dùng `getLanguage`) | ✅ |
| Hỗ trợ tiếng Anh | ✅ (vi + en) |
| Chơi được ở mọi tỉ lệ màn hình, giữ trạng thái khi đổi kích thước | ✅ đã thử 9:32, 9:16, 1:1, 16:9, 32:9 |
| Không khoá hướng màn hình | ✅ |
| Cảm ứng + chuột cho mọi thao tác; không chặn phím Esc | ✅ |
| Đồ hoạ nét ở mọi mật độ điểm ảnh | ✅ vẽ theo devicePixelRatio (tối đa 3) |
| Không có link ngoài, lời mời chia sẻ, nút thoát, quảng cáo hay thanh toán ngoài | ✅ |
| Chỉ dùng đường dẫn tương đối; tên file chỉ gồm chữ, số và `_ - .` | ✅ |
| Dung lượng: lúc tải đầu < 30 MiB, mỗi file < 30 MiB (nên < 512 KiB) | ✅ ~50 KB |

## Việc còn phải tự làm

- Thử trên điện thoại thật (Android và iOS) và trên Firefox/Safari.
- Chạy bộ test chính thức (test suite) khi được cấp quyền:
  https://developers.google.com/youtube/gaming/playables/reference/test_suite_guide
- Đọc hai trang yêu cầu chưa đối chiếu: Privacy & Data, Trust & Safety.
- Chuẩn bị cho Developer Portal: thumbnail nhiều tỉ lệ (không chứa logo hay branding), mô tả, thể loại.
- Lấy link công khai: nén `index.html` và `game.js` thành file zip rồi upload lên itch.io (chọn "played in the browser"), hoặc dùng GitHub Pages.

## Thumbnail

`marketing/thumbnail.html` vẽ thumbnail ở kích thước bất kỳ:
`marketing/thumbnail.html?w=1920&h=1080&title=1` (`title=0`: bản không chữ, `lang=vi`: tiêu đề "Hứng Sao").
Mở trong trình duyệt → chuột phải vào ảnh → Save image as…

Khi nộp game cho YouTube, chỉ nén `index.html` và `game.js`, không nén thư mục `marketing/`.
