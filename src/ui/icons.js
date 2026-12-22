// Line icons for the action buttons (drawn here, no downloads).
const P = {
  fire: '<path d="M9 21V9.5C9 6 10.500 3.500 12 2c1.500 1.500 3 4 3 7.500V21z" fill="currentColor" stroke="none"/><path d="M8 21h8M9 17h6" />',
  aim: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  jump: '<path d="M12 15V3M7 8l5-5 5 5M5 20h14"/>',
  climb: '<path d="M4 21h5v-6h5V9h6V3M7 9l3-3 3 3M10 6v5"/>',
  crouch: '<circle cx="14.500" cy="5" r="2.300" fill="currentColor"/><path d="M13 9l-4 4 5 2-1 6M9 13l-4 1 1 6M13.500 9.500l5 3"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.500-5.800M20 3v5h-5"/>',
  grenade: '<circle cx="11" cy="14.500" r="6.500"/><path d="M9 8V4.500h4V8M13 5h3.500l2 4M6 12.500h10M6 16.500h10M11 8.500v12"/>',
  slash: '<path d="M3 21l4-4M5 15l4 4M7 17C14 13 19 8 21 3c-6 1.500-11 6-14 12z"/>',
  punch: '<path d="M5 11V8.500a1.700 1.700 0 0 1 3.400 0V7a1.700 1.700 0 0 1 3.400 0v.5a1.700 1.700 0 0 1 3.400 0V9a1.700 1.700 0 0 1 3.300.5V14c0 4-2.500 7-6.500 7S5 18 5 14.500zM8.400 8.500V12M11.800 7.500V12M15.200 9v3"/>',
  kick: '<path d="M8 3v9c0 2 1 3 3 3.300l7 1.200c1.800.4 3 1.500 3 3.500H5V3zM5 17h9"/>',
  gun: '<path d="M2 9h13l1.500-1.500H22V10h-4l-1 2h-4l-1.500 5H8l1-5H6l-3 3H1.500z" fill="currentColor" stroke="none"/>',
  hand: '<path d="M7 12V6a1.500 1.500 0 0 1 3 0v5-7a1.500 1.500 0 0 1 3 0v7-6a1.500 1.500 0 0 1 3 0v7-4a1.500 1.500 0 0 1 3 0v7c0 4-3 7-6.500 7S7 20 4.500 14.500c-.6-1.600 1.300-2.500 2.500-1z"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3.500"/>',
};
export const icon = (name) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`;
export function setIcon(el, name, label) {
  if (el.dataset.icon === name) return;
  el.dataset.icon = name;
  el.setAttribute('aria-label', label);
  el.innerHTML = `${icon(name)}<span>${label}</span>`;
}
export function dressButtons() {
  const set = (id, name, label) => setIcon(document.getElementById(id), name, label);
  set('fire-btn', 'fire', 'Fire'); set('aim-btn', 'aim', 'Aim'); set('jump-btn', 'jump', 'Jump'); set('crouch-btn', 'crouch', 'Crouch');
  set('reload-btn', 'reload', 'Reload'); set('throw-btn', 'grenade', 'Grenade');
  set('weapon-gun', 'gun', 'Rifle'); set('weapon-cutlass', 'slash', 'Cutlass'); set('weapon-unarmed', 'punch', 'Fists');
  const p = document.getElementById('pause-btn'); p.innerHTML = icon('pause');
}
