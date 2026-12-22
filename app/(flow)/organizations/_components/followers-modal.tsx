"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorMessage, type Dto } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { IconVerified } from "@/components/ui/icons";
import { Avatar, EmptyState, Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

const PAGE = 30;

const userName = (u: Dto.PublicUserDto) => u.displayName || [u.firstName, u.lastName].filter(Boolean).join(" ") || "Nest user";

/** Followers of an organization (GET /organizations/:id/followers), opened from the profile's Followers count. */
export function FollowersModal({ orgId, name, open, onClose }: { orgId: string; name: string; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [list, setList] = useState<{ orgId: string; rows: Dto.FollowRequestDto[]; page: number; hasMore: boolean; error?: string } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const view = list?.orgId === orgId ? list : null;

  useEffect(() => {
    if (!open) return;
    let live = true;
    api.social
      .orgFollowers(orgId, { page: 1, limit: PAGE })
      .then((res) => {
        if (!live) return;
        const total = res.pagination?.totalPages;
        setList({ orgId, rows: res.data, page: 1, hasMore: total != null ? 1 < total : res.data.length >= PAGE });
      })
      .catch((e) => live && setList({ orgId, rows: [], page: 1, hasMore: false, error: errorMessage(e) }));
    return () => {
      live = false;
    };
  }, [open, orgId]);

  const loadMore = async () => {
    if (!view || loadingMore) return;
    setLoadingMore(true);
    const next = view.page + 1;
    try {
      const res = await api.social.orgFollowers(orgId, { page: next, limit: PAGE });
      const total = res.pagination?.totalPages;
      setList((s) =>
        s && s.orgId === orgId
          ? {
              ...s,
              rows: [...s.rows, ...res.data.filter((r) => !s.rows.some((x) => x.id === r.id))],
              page: next,
              hasMore: total != null ? next < total : res.data.length >= PAGE,
            }
          : s,
      );
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Followers">
      <div className="-mx-2 max-h-[60vh] overflow-y-auto px-2">
        {!view ? (
          <div className="grid min-h-[160px] place-items-center">
            <Spinner />
          </div>
        ) : view.rows.length === 0 ? (
          <EmptyState title={view.error ? "Couldn't load followers" : "No followers yet"} sub={view.error ?? `Be the first to follow ${name}.`} />
        ) : (
          <div className="flex flex-col">
            {view.rows.map((r) => {
              const n = userName(r.user);
              return (
                <Link
                  key={r.id}
                  href={`/users/${r.user.id}`}
                  onClick={onClose}
                  className="flex items-center gap-4 border-b border-border py-3 last:border-0 hover:opacity-90"
                >
                  <Avatar src={r.user.avatarType === "video" ? r.user.avatarPoster ?? r.user.avatar : r.user.avatar} alt={n} size={48} />
                  <div className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-1.5 truncate text-[16px] font-semibold text-text">
                      {n}
                      {r.user.verified && <IconVerified size={16} className="text-accent" />}
                    </span>
                    {r.user.title && <span className="truncate text-[13px] text-muted">{r.user.title}</span>}
                  </div>
                </Link>
              );
            })}
            {view.hasMore && (
              <Button variant="white" size="sm" onClick={loadMore} loading={loadingMore} className="mx-auto mt-4">
                Load more
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
