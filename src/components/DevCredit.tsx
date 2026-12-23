import Image from "next/image";

export default function DevCredit() {
  return (
    <a className="credit" href="https://devshaarif.com" target="_blank" rel="noopener">
      <Image src="/devshaarif.png" alt="" width={24} height={24} />
      <span>Developed by <b>devshaarif.com</b></span>
    </a>
  );
}
