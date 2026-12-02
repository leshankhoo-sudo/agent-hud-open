// The planner's gallery (TripGallery.jsx): eleven rooms of places, each hung with the places that have a real
// photo (photos.json); places without one are counted and listed in List mode, never shown as a made-up picture.
// Kyoto City has five rooms by kind of place; Uji and Miyazu have a room each; the other towns share a room per
// region of the prefecture (Tango, Chūtan, Nantan, Yamashiro), and each picture names its town.
// Which municipality a place is in comes from point_municipality.json (point in the N03 polygons).
const KC = '26100';
const isKC = (c) => !!c && c.startsWith('261');
// a traditional Japanese colour for each room (the curtain at its door, the runner, the label bars)
export const ROOMS = [
  { id: 'kc-temples', ja: '京都市 · 寺院', en: 'Kyoto City · Temples', color: '#8a5b8c', kana: '寺', test: (c, cat) => isKC(c) && cat === 'temple' },
  { id: 'kc-shrines', ja: '京都市 · 神社', en: 'Kyoto City · Shrines', color: '#d0562f', kana: '社', test: (c, cat) => isKC(c) && cat === 'shrine' },
  { id: 'kc-sights', ja: '京都市 · 名所', en: 'Kyoto City · Sights', color: '#8c7b3e', kana: '名', test: (c, cat) => isKC(c) && (cat === 'attraction' || cat === 'castle' || cat === 'garden') },
  { id: 'kc-views', ja: '京都市 · 眺め', en: 'Kyoto City · Viewpoints', color: '#2f8b8f', kana: '景', test: (c, cat) => isKC(c) && cat === 'viewpoint' },
  { id: 'kc-museums', ja: '京都市 · 博物館', en: 'Kyoto City · Museums', color: '#2c4f7c', kana: '館', test: (c, cat) => isKC(c) && cat === 'museum' },
  { id: 'uji', ja: '宇治市', en: 'Uji', color: '#7d8a3a', kana: '宇', codes: ['26204'] },
  { id: 'yamashiro', ja: '山城', en: 'Yamashiro · the south', color: '#c48a1c', kana: '山',
    codes: ['26207', '26208', '26209', '26210', '26211', '26214', '26303', '26322', '26343', '26344', '26364', '26365', '26366', '26367'] },
  { id: 'nantan', ja: '南丹', en: 'Nantan · Kameoka and the hills', color: '#4f8f66', kana: '南', codes: ['26206', '26213', '26407'] },
  { id: 'chutan', ja: '中丹', en: 'Chūtan · Fukuchiyama, Maizuru, Ayabe', color: '#b4593a', kana: '中', codes: ['26201', '26202', '26203'] },
  { id: 'tango', ja: '丹後', en: 'Tango · the north coast', color: '#2a4a7a', kana: '丹', codes: ['26212', '26463', '26465'] },
  { id: 'miyazu', ja: '宮津市', en: 'Miyazu · Amanohashidate', color: '#3a6ea5', kana: '宮', codes: ['26205'] },
];
const inRoom = (room, code, cat) => (room.test ? room.test(code, cat) : room.codes.includes(code));
// after the Kyoto City rooms, south to north: the order a visitor leaving the city would meet them
export const ROOM_ORDER = ROOMS.map((r) => r.id);

// { rooms: [{ ...room, ids: [with a photo], all: [every place], without: n }], byId: Map(id -> room id) }
export function galleryRooms({ attractions, pointMuni, photos }) {
  const pts = pointMuni?.points || {}, ph = photos || {};
  const rooms = ROOMS.map((r) => ({ ...r, ids: [], all: [], without: 0 }));
  const byId = new Map();
  for (const f of attractions || []) {
    const p = f.properties, code = pts[p.id];
    if (!code) continue;   // outside the prefecture polygons: in no room
    const room = rooms.find((r) => inRoom(r, code, p.category));
    if (!room) continue;
    room.all.push(p.id);
    byId.set(p.id, room.id);
    if (ph[p.id]?.src) room.ids.push(p.id); else room.without++;
  }
  return { rooms, byId };
}
export { KC };
