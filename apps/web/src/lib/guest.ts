export interface Guest {
  id: string;
  name: string;
  email: string;
  color: string;
}

export function getGuest(): Guest | null {
  const user = localStorage.getItem('guest-data');
  if (!user) {
    return null;
  }

  return JSON.parse(user) as Guest;
}

export function setGuest(guest: Guest) {
  localStorage.setItem('guest-data', JSON.stringify(guest));
}

// Joining is where a guest agrees to being recorded, so it's remembered per
// room: someone returning for another interview is asked again.
const joinedKey = (roomId: string) => `guest-joined:${roomId}`;

export const hasJoinedRoom = (roomId: string) => localStorage.getItem(joinedKey(roomId)) !== null;

export const rememberJoinedRoom = (roomId: string) =>
  localStorage.setItem(joinedKey(roomId), new Date().toISOString());

export function clearGuest() {
  localStorage.removeItem('guest-data');
}
