"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/form";
import { DisplayTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, isApiError } from "@/lib/api";
import { loadTaxonomy, setMe, taxonomyKey } from "@/lib/api/session";
import { useNest } from "@/lib/store";

export default function InterestsPage() {
  const router = useRouter();
  const toast = useToast();
  const saved = useNest((s) => s.interests);
  const hydrated = useNest((s) => s.hydrated);
  const options = useNest((s) => s.taxonomy.interest);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadTaxonomy("interest");
  }, []);

  useEffect(() => {
    // Sync from the persisted store once hydrated (keys; older sessions may hold labels).
    if (hydrated && saved.length && options)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelected(saved.map((v) => taxonomyKey("interest", v)).filter((k): k is string => !!k));
  }, [hydrated, saved, options]);

  const toggle = (tag: string) =>
    setSelected((s) => (s.includes(tag) ? s.filter((x) => x !== tag) : [...s, tag]));

  const save = async () => {
    if (!selected.length) {
      toast("Pick at least one interest", "error");
      return;
    }
    setBusy(true);
    try {
      setMe(await api.users.setInterests(selected));
      toast("Interests saved", "success");
      router.push("/onboarding/profile");
    } catch (e) {
      if (isApiError(e, "INVALID_INTEREST")) {
        const bad = (e.details as { invalid?: string[] } | undefined)?.invalid ?? [];
        setSelected((s) => s.filter((k) => !bad.includes(k)));
        toast("Some interests are no longer available. Please review your picks.", "error");
      } else toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <FlowPage title="Back" backHref="/auth/sign-up" width="sm">
      <div className="flex flex-col gap-8">
        <DisplayTitle sub="Interest tags personalize discovery">
          Choose
          <br />
          Interests
        </DisplayTitle>

        {options ? (
          <div className="flex flex-wrap gap-3">
            {options.map((tag) => (
              <Chip key={tag.key} size="lg" active={selected.includes(tag.key)} removable onClick={() => toggle(tag.key)}>
                {tag.label}
              </Chip>
            ))}
          </div>
        ) : (
          <div className="grid place-items-center py-10">
            <Spinner />
          </div>
        )}

        <Button type="button" variant="white" size="lg" block onClick={save} loading={busy} className="mt-4 max-w-[380px]">
          Save &amp; Continue
        </Button>
      </div>
    </FlowPage>
  );
}
