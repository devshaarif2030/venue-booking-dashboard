/** Marlowe House: an arched door, left ajar. */
export default function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden>
        <rect width="32" height="32" rx="9" fill="#101010" />
        <path d="M9 25V14a7 7 0 0 1 14 0v11" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M13 25V14.5c0-2 1.6-3.4 4-4V25z" fill="#5C9DFF" />
      </svg>
      Marlowe House
    </span>
  );
}
