export type Sticker = {
  id: string
  name: string
  url: string
}

const NOTO_STICKERS = [
  ['1f600', 'Cười vui'],
  ['1f603', 'Cười rạng rỡ'],
  ['1f604', 'Cười tít mắt'],
  ['1f601', 'Cười khoe răng'],
  ['1f606', 'Cười lớn'],
  ['1f605', 'Cười ngượng'],
  ['1f602', 'Cười ra nước mắt'],
  ['1f923', 'Cười lăn lộn'],
  ['1f60a', 'Cười dịu dàng'],
  ['1f609', 'Nháy mắt'],
  ['1f60d', 'Mắt trái tim'],
  ['1f970', 'Yêu thương'],
  ['1f618', 'Gửi nụ hôn'],
  ['1f60e', 'Ngầu'],
  ['1f914', 'Đang suy nghĩ'],
  ['1f928', 'Nghi ngờ'],
  ['1f92b', 'Giữ im lặng'],
  ['1f92d', 'Che miệng'],
  ['1f62e', 'Ngạc nhiên'],
  ['1f632', 'Sửng sốt'],
  ['1f622', 'Buồn khóc'],
  ['1f62d', 'Khóc lớn'],
  ['1f624', 'Hậm hực'],
  ['1f621', 'Tức giận'],
  ['1f634', 'Đang ngủ'],
  ['1f973', 'Ăn mừng'],
  ['1f44d', 'Thích'],
  ['1f44f', 'Vỗ tay'],
  ['1f64f', 'Cảm ơn'],
  ['1f44b', 'Vẫy tay chào'],
]

export const STICKERS: Sticker[] = NOTO_STICKERS.map(([id, name]) => ({
  id,
  name,
  url: `https://fonts.gstatic.com/s/e/notoemoji/latest/${id}/512.webp`,
}))

export function findSticker(id: string) {
  return STICKERS.find((sticker) => sticker.id === id)
}
