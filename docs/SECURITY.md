# AI Camera Analytics: bảo mật và pháp lý

| # | Phát hiện (`file:dòng`) | Mức (Cao / Vừa / Thấp) | Cách tái hiện | Trạng thái |
|---|--------------------------|------------------------|---------------|------------|

## Đã kiểm tra
- [ ] Mỗi trang và server action kiểm tra đăng nhập và vai
- [ ] Không xem hay sửa được dữ liệu của người khác bằng cách đổi ID
- [ ] Đầu vào được kiểm tra ở server; không nối chuỗi vào SQL
- [ ] Không có secret trong git; `.env` bị ignore
- [ ] `npm audit --omit=dev`
- [ ] Thư viện, ảnh, font có giấy phép dùng được; không dùng thương hiệu hay nội dung của người khác
- [ ] Dữ liệu cá nhân thu thập gì, giữ bao lâu, xoá thế nào
