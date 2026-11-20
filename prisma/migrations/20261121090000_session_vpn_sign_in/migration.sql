-- Session opened through the developer VPN (src/lib/vpn-sign-in.ts).
ALTER TABLE "Session" ADD COLUMN "vpnSignIn" BOOLEAN NOT NULL DEFAULT false;
