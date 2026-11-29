"use client";

import { Check, Copy, Share } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ShareDialog({
  roomId,
  roomName,
  hasPassword,
  open,
  onOpenChange,
}: {
  roomId: string;
  roomName: string;
  hasPassword: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  // Only read inside the dialog content, which never renders on the server.
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/r/${roomId}`;
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[380px]">
        <DialogHeader className="items-center pt-2 text-center">
          <DialogTitle>Invite People</DialogTitle>
          <DialogDescription>
            Scan, share the link, or tell them the code.{hasPassword ? " They'll also need the password." : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-5">
          <div className="rounded-3xl bg-white p-4 shadow-apple ring-1 ring-black/5">
            {url && <QRCodeSVG value={url} size={168} marginSize={0} fgColor="#1d1d1f" />}
          </div>
          <div className="text-center">
            <p className="text-[11px] font-semibold tracking-wider text-label-secondary uppercase">Room Code</p>
            <p className="mt-1 font-mono text-3xl font-semibold tracking-[0.25em] uppercase">{roomId}</p>
          </div>
          <div className="grid w-full gap-2">
            <Button size="lg" onClick={copy}>
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy Link"}
            </Button>
            {canShare && (
              <Button
                size="lg"
                variant="secondary"
                onClick={() => navigator.share({ title: `Join ${roomName} on Couch`, url }).catch(() => {})}
              >
                <Share /> Share…
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
