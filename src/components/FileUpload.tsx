import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Upload, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

import { translateError } from "@/lib/error-messages";
interface Props {
  folder: string;
  onUploaded: (info: { url: string; path: string; name: string }) => void;
  label?: string;
  accept?: string;
}

export function FileUpload({ folder, onUploaded, label = "Загрузить файл", accept }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);

  async function handle(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    const path = `${folder}/${Date.now()}_${file.name.replace(/[^\w.\-]/g, "_")}`;
    const { error } = await supabase.storage.from("attachments").upload(path, file);
    setLoading(false);
    if (error) return toast.error(translateError(error));
    const { data: pub } = supabase.storage.from("attachments").getPublicUrl(path);
    onUploaded({ url: pub.publicUrl, path, name: file.name });
    if (ref.current) ref.current.value = "";
  }

  return (
    <>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={handle} />
      <Button type="button" variant="outline" onClick={() => ref.current?.click()} disabled={loading}>
        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
        {label}
      </Button>
    </>
  );
}
