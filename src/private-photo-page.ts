export async function privatePhotoPage(profileId: string, offset: number, signal?: AbortSignal): Promise<{
  photos: string[]; nextOffset: number | null;
}> {
  const params = new URLSearchParams({ offset: String(offset) });
  const response = await fetch("/api/media?" + params, {
    headers: { "X-Owner-Profile": profileId }, cache: "no-store", signal,
  });
  if (!response.ok) throw Error("Could not list private images.");
  return response.json();
}
