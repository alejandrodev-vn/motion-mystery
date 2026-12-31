# Motion Mystery · Túi mù vận động

Game web vận động qua camera. Cùng một động tác có thể điều khiển nhiều cảnh, với cảnh kế tiếp chỉ lộ ra khi người chơi hoàn thành cảnh hiện tại.

- [Bổ củi](dist/tro-choi/bo-cui/index.html) dùng động tác giơ tay cao hơn vai rồi hạ xuống trước ngực. Có thể chơi bằng nút **Bổ**.
- [Túi mù vận động](dist/tro-choi/tui-mu-van-dong/index.html) dùng động tác đưa tay qua lại theo chiều ngang để hoàn thành từng cảnh.

## Chạy tại máy

```sh
python3 -m http.server 4173 --directory dist
```

Mở [thư viện trò chơi tại localhost](http://localhost:4173/). Trình duyệt cần quyền camera để chơi bằng cử chỉ. Nhận diện chuyển động chạy trên thiết bị. Khi tự triển khai, phục vụ thư mục `dist/` tại thư mục gốc của tên miền qua HTTPS để dùng camera.

## Thành phần bên thứ ba

- Bộ nhận diện [MediaPipe Tasks Vision và Pose Landmarker Lite](dist/assets/pose/SOURCES.txt).
- Hiệu ứng giao diện dựa trên [Aura Clash UI](https://github.com/finktheartist/aura-clash-ui). [Giấy phép MIT](dist/assets/Aura-Clash-UI-LICENSE.txt).
- Phông chữ [Be Vietnam Pro](dist/assets/fonts/BeVietnamPro-OFL.txt) và [Lora](dist/assets/fonts/Lora-OFL.txt).
