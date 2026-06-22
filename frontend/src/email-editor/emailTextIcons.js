const ICON_SIZE = 18;
const ICON_COLOR = '374151';

function iconImg(collection, name, color = ICON_COLOR, size = ICON_SIZE) {
  const src = `https://api.iconify.design/${collection}/${name}.svg?color=%23${color}&width=${size}&height=${size}`;
  return (
    `<img src="${src}" alt="" width="${size}" height="${size}"`
    + ' style="vertical-align:middle;display:inline-block;margin:0 2px;border:0;" />'
  );
}

function emoji(char) {
  return `<span style="font-size:18px;line-height:1;vertical-align:middle;">${char}</span>`;
}

export const TEXT_ICON_CATEGORIES = [
  {
    id: 'emoji',
    label: 'Emoji',
    items: [
      { id: 'wave', label: 'Wave', preview: '👋', html: emoji('👋') },
      { id: 'smile', label: 'Smile', preview: '😊', html: emoji('😊') },
      { id: 'heart', label: 'Heart', preview: '❤️', html: emoji('❤️') },
      { id: 'fire', label: 'Fire', preview: '🔥', html: emoji('🔥') },
      { id: 'star-eyes', label: 'Star eyes', preview: '🤩', html: emoji('🤩') },
      { id: 'party', label: 'Party', preview: '🎉', html: emoji('🎉') },
      { id: 'gift', label: 'Gift', preview: '🎁', html: emoji('🎁') },
      { id: 'rocket', label: 'Rocket', preview: '🚀', html: emoji('🚀') },
      { id: 'bulb', label: 'Idea', preview: '💡', html: emoji('💡') },
      { id: 'trophy', label: 'Trophy', preview: '🏆', html: emoji('🏆') },
      { id: 'money', label: 'Money', preview: '💰', html: emoji('💰') },
      { id: 'cart', label: 'Cart', preview: '🛒', html: emoji('🛒') },
      { id: 'tag', label: 'Tag', preview: '🏷️', html: emoji('🏷️') },
      { id: 'calendar', label: 'Calendar', preview: '📅', html: emoji('📅') },
      { id: 'clock', label: 'Clock', preview: '⏰', html: emoji('⏰') },
      { id: 'email', label: 'Email', preview: '📧', html: emoji('📧') },
      { id: 'phone', label: 'Phone', preview: '📞', html: emoji('📞') },
      { id: 'pin', label: 'Location', preview: '📍', html: emoji('📍') },
      { id: 'check-mark', label: 'Check', preview: '✅', html: emoji('✅') },
      { id: 'warning', label: 'Warning', preview: '⚠️', html: emoji('⚠️') },
      { id: 'info', label: 'Info', preview: 'ℹ️', html: emoji('ℹ️') },
      { id: 'thumbs-up', label: 'Thumbs up', preview: '👍', html: emoji('👍') },
      { id: 'clap', label: 'Clap', preview: '👏', html: emoji('👏') },
      { id: 'sparkle', label: 'Sparkle', preview: '✨', html: emoji('✨') },
    ],
  },
  {
    id: 'symbols',
    label: 'Symbols',
    items: [
      { id: 'check', label: 'Check', preview: '✓', html: '<span style="color:#059669;font-weight:700;">✓</span>' },
      { id: 'cross', label: 'Cross', preview: '✗', html: '<span style="color:#dc2626;font-weight:700;">✗</span>' },
      { id: 'star', label: 'Star', preview: '★', html: '<span style="color:#f59e0b;">★</span>' },
      { id: 'star-outline', label: 'Star outline', preview: '☆', html: '<span style="color:#f59e0b;">☆</span>' },
      { id: 'bullet', label: 'Bullet', preview: '•', html: '<span style="color:#2563eb;">•</span>' },
      { id: 'diamond', label: 'Diamond', preview: '◆', html: '<span style="color:#7c3aed;">◆</span>' },
      { id: 'arrow-right', label: 'Arrow', preview: '→', html: '<span style="color:#2563eb;">→</span>' },
      { id: 'arrow-left', label: 'Arrow left', preview: '←', html: '<span style="color:#2563eb;">←</span>' },
      { id: 'arrow-up', label: 'Arrow up', preview: '↑', html: '<span style="color:#2563eb;">↑</span>' },
      { id: 'arrow-down', label: 'Arrow down', preview: '↓', html: '<span style="color:#2563eb;">↓</span>' },
      { id: 'plus', label: 'Plus', preview: '+', html: '<span style="font-weight:700;">+</span>' },
      { id: 'minus', label: 'Minus', preview: '−', html: '<span style="font-weight:700;">−</span>' },
    ],
  },
  {
    id: 'icons',
    label: 'Icons',
    items: [
      { id: 'icon-email', label: 'Email', preview: '✉', html: iconImg('mdi', 'email') },
      { id: 'icon-phone', label: 'Phone', preview: '☎', html: iconImg('mdi', 'phone') },
      { id: 'icon-map', label: 'Location', preview: '📍', html: iconImg('mdi', 'map-marker') },
      { id: 'icon-calendar', label: 'Calendar', preview: '📅', html: iconImg('mdi', 'calendar') },
      { id: 'icon-clock', label: 'Clock', preview: '🕐', html: iconImg('mdi', 'clock-outline') },
      { id: 'icon-star', label: 'Star', preview: '★', html: iconImg('mdi', 'star', 'f59e0b') },
      { id: 'icon-heart', label: 'Heart', preview: '♥', html: iconImg('mdi', 'heart', 'dc2626') },
      { id: 'icon-cart', label: 'Cart', preview: '🛒', html: iconImg('mdi', 'cart') },
      { id: 'icon-tag', label: 'Tag', preview: '🏷', html: iconImg('mdi', 'tag') },
      { id: 'icon-gift', label: 'Gift', preview: '🎁', html: iconImg('mdi', 'gift') },
      { id: 'icon-truck', label: 'Delivery', preview: '🚚', html: iconImg('mdi', 'truck') },
      { id: 'icon-check', label: 'Check circle', preview: '✓', html: iconImg('mdi', 'check-circle', '059669') },
      { id: 'icon-info', label: 'Info', preview: 'i', html: iconImg('mdi', 'information', '2563eb') },
      { id: 'icon-alert', label: 'Alert', preview: '!', html: iconImg('mdi', 'alert-circle', 'd97706') },
      { id: 'icon-link', label: 'Link', preview: '🔗', html: iconImg('mdi', 'link') },
      { id: 'icon-download', label: 'Download', preview: '↓', html: iconImg('mdi', 'download') },
      { id: 'icon-user', label: 'User', preview: '👤', html: iconImg('mdi', 'account') },
      { id: 'icon-users', label: 'Team', preview: '👥', html: iconImg('mdi', 'account-group') },
      { id: 'icon-building', label: 'Business', preview: '🏢', html: iconImg('mdi', 'office-building') },
      { id: 'icon-chart', label: 'Growth', preview: '📈', html: iconImg('mdi', 'chart-line', '059669') },
      { id: 'icon-shield', label: 'Secure', preview: '🛡', html: iconImg('mdi', 'shield-check', '059669') },
      { id: 'icon-play', label: 'Play', preview: '▶', html: iconImg('mdi', 'play-circle', '2563eb') },
      { id: 'icon-web', label: 'Website', preview: '🌐', html: iconImg('mdi', 'web') },
      { id: 'icon-share', label: 'Share', preview: '↗', html: iconImg('mdi', 'share-variant') },
    ],
  },
];

export function searchTextIcons(query) {
  const q = query.trim().toLowerCase();
  if (!q) return TEXT_ICON_CATEGORIES;

  return TEXT_ICON_CATEGORIES
    .map((category) => ({
      ...category,
      items: category.items.filter(
        (item) => item.label.toLowerCase().includes(q) || item.preview.includes(q),
      ),
    }))
    .filter((category) => category.items.length > 0);
}
