import Image from "next/image";

export default function DevCredit() {
  return (
    <footer className="credit"><a href="https://devshaarif.com" target="_blank" rel="noopener">
      <Image src="/devshaarif.png" alt="" width={24} height={24} />
      <span>Developed by <b>devshaarif.com</b></span>
    </a></footer>
  );
}
