"use client";

import { useRouter } from "next/navigation";
import { useNest } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/primitives";

/** Figma "Logout": "Are you sure you want to log out?" → Cancel / Yes Logout. */
export function LogoutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const signOut = useNest((s) => s.signOut);
  return (
    <Modal open={open} onClose={onClose} hideClose className="max-w-[420px] text-center">
      <div className="flex flex-col items-center gap-3 pt-2">
        <h2 className="text-[24px] font-semibold text-text">Logout</h2>
        <p className="text-sm text-muted">Are you sure you want to log out?</p>
        <div className="mt-4 grid w-full grid-cols-2 gap-3">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="white"
            onClick={() => {
              onClose();
              signOut();
              router.push("/auth/role");
            }}
          >
            Yes Logout
          </Button>
        </div>
      </div>
    </Modal>
  );
}
