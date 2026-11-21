// The name a phone connects with, shown in OpenInbox ("Google Pixel 8 wants to connect") and in
// its Phones list: the make and model, not the name someone gave the phone in its settings.
export interface DeviceInfo {
  os: string;
  brand: string | null;
  manufacturer: string | null;
  modelName: string | null;
  osName: string | null;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function describeDevice(d: DeviceInfo): string {
  if (d.os === 'web') return d.osName ? `Browser on ${d.osName}` : 'Web browser';
  const model = d.modelName?.trim();
  const brand = (d.brand ?? d.manufacturer)?.trim();
  if (!model) return brand ? `${capitalize(brand)} phone` : 'Phone';
  // "iPhone 15 Pro", "Redmi Note 12": the model already says who made it.
  if (d.os === 'ios' || !brand || model.toLowerCase().startsWith(brand.toLowerCase())) return model;
  return `${capitalize(brand)} ${model}`;
}
