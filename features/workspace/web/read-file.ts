import type { Attachment } from "../../../packages/shared";

export async function readAttachment(file: File): Promise<Attachment> {
  return {
    name: file.name,
    type: file.type as Attachment["type"],
    content: await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    }),
  };
}
