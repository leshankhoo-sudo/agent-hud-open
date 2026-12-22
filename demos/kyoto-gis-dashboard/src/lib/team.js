// The four people on the closing cards, in the owner's order. Only what they gave us is written here: an empty role or
// biography shows as "to be added", and a person without numbers has no number row; nothing is made up.
// Khoo's two numbers (places, bus routes) were taken off on 2026-12-22 (not wanted for now); the teammates fill theirs in later.
//   ig: the full address of their Instagram page (the Follow button then opens it; without it the button turns the card)
//   qr: their QR picture, a file in public/people/ such as 'khoo-qr.png' (without it a drawn stand-in is shown)
//   nums: up to two numbers, each { n, icon: 'pin' | 'bus', what }
export const team = () => [
  { id: 'p1', name: 'Khoo Le Shan', role: 'Website Designer who focuses on simplicity & usability.',
    bio: 'A planning student who believes good design starts with understanding the place. I focus on mapping, site analysis and 3D visualisation, and I enjoy vibe coding small tools that turn data into spaces people can picture.',
    nums: [], ig: '', qr: '' },
  { id: 'p2', name: 'Nicholas Lim Jun Xian', role: '', bio: '', nums: [], ig: '', qr: '' },
  { id: 'p3', name: 'Er Ze Xi', role: '', bio: '', nums: [], ig: '', qr: '' },
  { id: 'p4', name: 'Lui Ying Hui', role: '', bio: '', nums: [], ig: '', qr: '' },
];
