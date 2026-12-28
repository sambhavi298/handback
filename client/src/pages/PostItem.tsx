import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import { api, ApiError, type Item, type OwnItem } from "../api.ts";
import { showToast } from "../components/Toast.tsx";
import { Bone, Button, Field, FormError, LoadError } from "../components/ui.tsx";
import { useOptions } from "../hooks.ts";
import { shrinkPhoto } from "../shrink.ts";

type Picked = { file: Blob; preview: string };

// Used for a new post and for editing one. My activity passes the post along when it opens this page.
export function PostItem() {
  const editing = useParams().id !== undefined;
  const old = (useLocation().state as { item?: OwnItem } | null)?.item;
  const options = useOptions();
  if (editing && !old) return <Navigate to="/activity/posts" replace />;
  if (options.isPending) return <Bone className="mx-auto h-96 max-w-xl" />;
  if (options.isError) return <LoadError what="the form" retry={() => options.refetch()} />;
  return <PostForm key={old?.id ?? "new"} old={editing ? old : undefined} {...options.data} />;
}

const today = () => new Date().toLocaleDateString("en-CA"); // gives 2026-12-28, in local time

function PostForm({ old, categories, places }: { old?: OwnItem } & NonNullable<ReturnType<typeof useOptions>["data"]>) {
  const [categoryId, setCategoryId] = useState(String(old?.category.id ?? ""));
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [photoError, setPhotoError] = useState("");
  const navigate = useNavigate();
  const client = useQueryClient();
  const allowsPhotos = categories.find((category) => String(category.id) === categoryId)?.allowsPhotos ?? true;

  const send = useMutation({
    mutationFn: (form: FormData) => {
      if (old) return api<{ item: Item }>(`/items/${old.id}`, { method: "PATCH", body: Object.fromEntries(form) });
      if (allowsPhotos) photos.forEach((photo, i) => form.append("photos", photo.file, `photo-${i + 1}.jpg`));
      return api<{ item: Item }>("/items", { method: "POST", body: form, timeout: 30_000 });
    },
    onSuccess: ({ item }) => {
      client.invalidateQueries({ queryKey: ["items"] });
      client.invalidateQueries({ queryKey: ["mine", "posts"] });
      client.setQueryData(["item", item.id], item);
      showToast(old ? "Your changes are saved." : "Posted. Please take the item to the desk.");
      navigate(`/items/${item.id}`);
    },
  });
  const problems = send.error instanceof ApiError ? send.error.fields : {};

  async function addPhotos(files: File[]) {
    setPhotoError(photos.length + files.length > 3 ? "You can add up to 3 photos." : "");
    for (const file of files.slice(0, 3 - photos.length)) {
      try {
        const small = await shrinkPhoto(file);
        setPhotos((current) => [...current, { file: small, preview: URL.createObjectURL(small) }].slice(0, 3));
      } catch {
        setPhotoError(`${file.name} could not be opened. Use a JPEG, PNG or WebP photo.`);
      }
    }
  }
  // Free the memory used by previews when leaving the page.
  useEffect(() => () => photos.forEach((photo) => URL.revokeObjectURL(photo.preview)), []);

  return (
    <div className="mx-auto max-w-xl">
      <title>{old ? "Edit post | Handback" : "Post a found item | Handback"}</title>
      <h1 className="mb-6 text-3xl font-bold">{old ? "Edit your post" : "Post a found item"}</h1>
      <form
        className="grid gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate(new FormData(event.currentTarget));
        }}
      >
        <Field label="What did you find?" hint="For example: Black umbrella with a wooden handle" error={problems.title}>
          {(props) => <input {...props} name="title" defaultValue={old?.title} required minLength={3} maxLength={80} />}
        </Field>
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="Category" error={problems.categoryId}>
            {(props) => (
              <select {...props} name="categoryId" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required>
                <option value="" disabled>Choose one</option>
                {categories.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            )}
          </Field>
          <Field label="Where was it?" error={problems.placeId}>
            {(props) => (
              <select {...props} name="placeId" defaultValue={old?.place.id ?? ""} required>
                <option value="" disabled>Choose one</option>
                {places.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            )}
          </Field>
        </div>
        <Field label="When did you find it?" error={problems.foundOn}>
          {(props) => <input {...props} type="date" name="foundOn" defaultValue={old?.foundOn ?? today()} max={today()} required />}
        </Field>

        {!old && allowsPhotos && (
          <fieldset>
            <legend className="mb-1 font-bold">Photos (up to 3)</legend>
            <div className="grid grid-cols-3 gap-3">
              {photos.map((photo, i) => (
                <div key={photo.preview} className="relative aspect-square overflow-hidden rounded-lg border border-line">
                  <img src={photo.preview} alt={`Your photo ${i + 1}`} className="size-full object-cover" />
                  <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(photos.filter((each) => each !== photo))} className="absolute top-1 right-1 size-11 rounded-lg bg-ink/80 text-xl text-white">×</button>
                </div>
              ))}
              {photos.length < 3 && (
                <label className="flex aspect-square cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-line bg-card p-2 text-center font-bold focus-within:outline-3 focus-within:outline-green hover:border-green">
                  Add photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    onChange={(event) => {
                      void addPhotos([...(event.target.files ?? [])]);
                      event.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>
            <p className={`mt-1 text-sm ${photoError || problems.photos ? "font-bold text-danger" : "text-soft"}`}>
              {photoError || problems.photos || "Do not show the hidden detail in a photo."}
            </p>
          </fieldset>
        )}
        {!allowsPhotos && (
          <p className="rounded-lg bg-mist px-4 py-3">Cards are posted without a photo. Please do not type the card number anywhere.</p>
        )}

        <Field label="Description (optional)" hint="Everyone can read this." error={problems.description}>
          {(props) => <textarea {...props} name="description" rows={3} defaultValue={old?.description} maxLength={500} />}
        </Field>
        <div className="rounded-xl border-2 border-ticket bg-card p-4">
          <Field label="Hidden detail" hint="Something only the owner would know, such as a sticker inside the case. Only you and desk staff can see this." error={problems.hiddenDetail}>
            {(props) => <textarea {...props} name="hiddenDetail" rows={2} defaultValue={old?.hiddenDetail} required minLength={5} maxLength={300} />}
          </Field>
        </div>
        <FormError error={send.error} />
        <Button type="submit" disabled={send.isPending}>{send.isPending ? "Sending…" : old ? "Save changes" : "Post item"}</Button>
      </form>
    </div>
  );
}
