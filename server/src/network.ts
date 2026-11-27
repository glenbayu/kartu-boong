import os from 'node:os';
import type { ServerUrlsInfo } from '../../shared/types.js';

function isPrivateLanIpv4(address: string): boolean {
  if (address.startsWith('192.168.')) return true;
  if (address.startsWith('10.')) return true;
  const match = /^172\.(\d+)\./.exec(address);
  if (match) {
    const secondOctet = Number(match[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }
  return false;
}

function isLinkLocalIpv4(address: string): boolean {
  return address.startsWith('169.254.');
}

export function detectLanIpv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const privateIps: string[] = [];
  const otherIps: string[] = [];

  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      const isIpv4 = info.family === 'IPv4' || (info.family as unknown) === 4;
      if (!isIpv4 || info.internal) continue;
      if (isLinkLocalIpv4(info.address)) continue;

      if (isPrivateLanIpv4(info.address)) {
        if (!privateIps.includes(info.address)) {
          privateIps.push(info.address);
        }
      } else if (!otherIps.includes(info.address)) {
        otherIps.push(info.address);
      }
    }
  }

  return [...privateIps, ...otherIps];
}

export function getServerUrls(port: number): ServerUrlsInfo {
  const lanIps = detectLanIpv4Addresses();
  return {
    local: `http://localhost:${port}`,
    lan: lanIps.map((ip) => `http://${ip}:${port}`),
  };
}

export function printStartupBanner(
  port: number,
  mode: 'development' | 'production',
  urls: ServerUrlsInfo
): void {
  const divider = '============================================================';
  console.log('');
  console.log(divider);
  console.log(`  KARTU BOONG SERVER (${mode === 'production' ? 'PRODUCTION' : 'DEVELOPMENT'})`);
  console.log(divider);
  console.log(`  Port   : ${port} (bind 0.0.0.0)`);
  console.log(`  Lokal  : ${urls.local}`);
  if (urls.lan.length > 0) {
    urls.lan.forEach((lanUrl, idx) => {
      const label = idx === 0 ? '  LAN    :' : '          ';
      console.log(`${label} ${lanUrl}`);
    });
  } else {
    console.log('  LAN    : Tidak ada alamat IPv4 LAN aktif yang terdeteksi');
  }
  console.log('------------------------------------------------------------');
  console.log('  Buka alamat LAN di atas dari HP/laptop lain di Wi-Fi sama.');
  console.log(divider);
  console.log('');
}
