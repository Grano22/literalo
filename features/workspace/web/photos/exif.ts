/** Reads the fields that cameras write, which have the structure of TIFF. */
export type Value = string | number | number[];
export type Fields = Record<string, Value>;
export type Exif = { image: Fields; photo: Fields; gps: Fields };

const image: Record<number, string> = {
  ...{ 0x0100: "ImageWidth", 0x0101: "ImageLength", 0x0102: "BitsPerSample" },
  ...{ 0x010e: "ImageDescription", 0x010f: "Make", 0x0110: "Model" },
  ...{ 0x0112: "Orientation", 0x011a: "XResolution", 0x011b: "YResolution" },
  ...{ 0x0128: "ResolutionUnit", 0x0131: "Software", 0x0132: "DateTime" },
  ...{ 0x013b: "Artist", 0x013c: "HostComputer", 0x0213: "YCbCrPositioning" },
  ...{ 0x4746: "Rating", 0x8298: "Copyright", 0x9c9b: "XPTitle" },
  ...{ 0x9c9c: "XPComment", 0x9c9d: "XPAuthor", 0x9c9e: "XPKeywords" },
  ...{ 0x9c9f: "XPSubject", 0x8769: "ExifIFD", 0x8825: "GPSIFD" },
};
const photo: Record<number, string> = {
  ...{ 0x829a: "ExposureTime", 0x829d: "FNumber", 0x8822: "ExposureProgram" },
  ...{ 0x8827: "ISOSpeedRatings", 0x8830: "SensitivityType" },
  ...{
    0x8831: "StandardOutputSensitivity",
    0x8832: "RecommendedExposureIndex",
  },
  ...{ 0x9000: "ExifVersion", 0x9003: "DateTimeOriginal" },
  ...{ 0x9004: "DateTimeDigitized", 0x9010: "OffsetTime" },
  ...{ 0x9011: "OffsetTimeOriginal", 0x9012: "OffsetTimeDigitized" },
  ...{ 0x9101: "ComponentsConfiguration", 0x9102: "CompressedBitsPerPixel" },
  ...{ 0x9201: "ShutterSpeedValue", 0x9202: "ApertureValue" },
  ...{ 0x9203: "BrightnessValue", 0x9204: "ExposureBiasValue" },
  ...{ 0x9205: "MaxApertureValue", 0x9206: "SubjectDistance" },
  ...{ 0x9207: "MeteringMode", 0x9208: "LightSource", 0x9209: "Flash" },
  ...{ 0x920a: "FocalLength", 0x9214: "SubjectArea", 0x927c: "MakerNote" },
  ...{ 0x9286: "UserComment", 0x9290: "SubSecTime" },
  ...{ 0x9291: "SubSecTimeOriginal", 0x9292: "SubSecTimeDigitized" },
  ...{ 0xa000: "FlashpixVersion", 0xa001: "ColorSpace" },
  ...{ 0xa002: "PixelXDimension", 0xa003: "PixelYDimension" },
  ...{ 0xa20e: "FocalPlaneXResolution", 0xa20f: "FocalPlaneYResolution" },
  ...{ 0xa210: "FocalPlaneResolutionUnit", 0xa215: "ExposureIndex" },
  ...{ 0xa217: "SensingMethod", 0xa300: "FileSource", 0xa301: "SceneType" },
  ...{ 0xa401: "CustomRendered", 0xa402: "ExposureMode" },
  ...{ 0xa403: "WhiteBalance", 0xa404: "DigitalZoomRatio" },
  ...{ 0xa405: "FocalLengthIn35mmFilm", 0xa406: "SceneCaptureType" },
  ...{ 0xa407: "GainControl", 0xa408: "Contrast", 0xa409: "Saturation" },
  ...{ 0xa40a: "Sharpness", 0xa40c: "SubjectDistanceRange" },
  ...{ 0xa420: "ImageUniqueID", 0xa430: "CameraOwnerName" },
  ...{ 0xa431: "BodySerialNumber", 0xa432: "LensSpecification" },
  ...{ 0xa433: "LensMake", 0xa434: "LensModel", 0xa435: "LensSerialNumber" },
};
const gps: Record<number, string> = {
  ...{ 0: "GPSVersionID", 1: "GPSLatitudeRef", 2: "GPSLatitude" },
  ...{ 3: "GPSLongitudeRef", 4: "GPSLongitude", 5: "GPSAltitudeRef" },
  ...{ 6: "GPSAltitude", 7: "GPSTimeStamp", 8: "GPSSatellites" },
  ...{ 9: "GPSStatus", 10: "GPSMeasureMode", 11: "GPSDOP", 12: "GPSSpeedRef" },
  ...{ 13: "GPSSpeed", 14: "GPSTrackRef", 15: "GPSTrack" },
  ...{ 16: "GPSImgDirectionRef", 17: "GPSImgDirection", 18: "GPSMapDatum" },
  ...{ 19: "GPSDestLatitudeRef", 20: "GPSDestLatitude" },
  ...{ 21: "GPSDestLongitudeRef", 22: "GPSDestLongitude" },
  ...{ 23: "GPSDestBearingRef", 24: "GPSDestBearing" },
  ...{ 27: "GPSProcessingMethod", 28: "GPSAreaInformation" },
  ...{ 29: "GPSDateStamp", 31: "GPSHPositioningError" },
};
/** Bytes of each type of number. */
const sizes = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
/** Longer values are data of the camera and not made for reading. */
const longest = 64;
const readable = (text: string) =>
  text
    .replace(/\0[^]*$/, "")
    .replace(/[\x01-\x08\x0b-\x1f]/g, "")
    .trim();
/** Text without a named encoding is UTF-8, or Latin 1 when it cannot be. */
export function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("latin1").decode(bytes);
  }
}

export function readExif(bytes: Uint8Array): Exif | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = view.byteLength > 8 ? view.getUint16(0) : 0;
  const little = order === 0x4949;
  if ((!little && order !== 0x4d4d) || view.getUint16(2, little) !== 42) return;
  const number = (at: number, type: number) => {
    switch (type) {
      case 3:
        return view.getUint16(at, little);
      case 4:
        return view.getUint32(at, little);
      case 5:
        return view.getUint32(at, little) / view.getUint32(at + 4, little);
      case 6:
        return view.getInt8(at);
      case 8:
        return view.getInt16(at, little);
      case 9:
        return view.getInt32(at, little);
      case 10:
        return view.getInt32(at, little) / view.getInt32(at + 4, little);
      case 11:
        return view.getFloat32(at, little);
      case 12:
        return view.getFloat64(at, little);
      default:
        return view.getUint8(at);
    }
  };
  function value(name: string, type: number, count: number, at: number): Value {
    const part = () => bytes.subarray(at, at + count);
    if (name.startsWith("XP"))
      return readable(new TextDecoder("utf-16le").decode(part()));
    if (name === "UserComment" || /^GPS(Proc|Area)/.test(name)) {
      const code = decode(part().subarray(0, 8));
      const text = part().subarray(8);
      return code.startsWith("UNICODE")
        ? readable(
            new TextDecoder(little ? "utf-16le" : "utf-16be").decode(text),
          )
        : readable(decode(text));
    }
    if (type === 2 || /Version$/.test(name)) return readable(decode(part()));
    if (count > longest) return `(${count * sizes[type]} bytes)`;
    const all = Array.from({ length: count }, (_, i) =>
      number(at + i * sizes[type], type),
    );
    return all.length === 1 ? all[0] : all;
  }
  function directory(at: number, names: Record<number, string>): Fields {
    const found: Fields = {};
    if (at < 8 || at + 2 > view.byteLength) return found;
    const count = view.getUint16(at, little);
    for (let i = 0; i < count; i++) {
      const entry = at + 2 + i * 12;
      // What a damaged file still has is shown.
      if (entry + 12 > view.byteLength) break;
      const tag = view.getUint16(entry, little);
      const type = view.getUint16(entry + 2, little);
      const n = view.getUint32(entry + 4, little);
      const size = (sizes[type] ?? 0) * n;
      const place = size > 4 ? view.getUint32(entry + 8, little) : entry + 8;
      if (!size || place + size > view.byteLength) continue;
      const name = names[tag] ?? "0x" + tag.toString(16).padStart(4, "0");
      found[name] = value(name, type, n, place);
    }
    return found;
  }
  const first = directory(view.getUint32(4, little), image);
  const { ExifIFD, GPSIFD, ...rest } = first;
  return {
    image: rest,
    photo: typeof ExifIFD === "number" ? directory(ExifIFD, photo) : {},
    gps: typeof GPSIFD === "number" ? directory(GPSIFD, gps) : {},
  };
}

export type Place = {
  latitude: number;
  longitude: number;
  altitude?: number;
  direction?: number;
};
export function placeOf({ gps }: Exif): Place | undefined {
  const degrees = (name: string, negative: string) => {
    const value = gps[name];
    if (!Array.isArray(value)) return NaN;
    const [d, m = 0, s = 0] = value;
    // Some write zero of zero when there are no seconds.
    const sum = d + (m || 0) / 60 + (s || 0) / 3600;
    return String(gps[name + "Ref"]).toUpperCase() === negative ? -sum : sum;
  };
  const latitude = degrees("GPSLatitude", "S");
  const longitude = degrees("GPSLongitude", "W");
  const real = Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  // Zero for both is what devices write that did not find their place.
  if (!real || (!latitude && !longitude)) return;
  const { GPSAltitude: high, GPSImgDirection: direction } = gps;
  return {
    latitude,
    longitude,
    ...(typeof high === "number" &&
      isFinite(high) && {
        altitude: gps["GPSAltitudeRef"] === 1 ? -high : high,
      }),
    ...(typeof direction === "number" && isFinite(direction) && { direction }),
  };
}
/** 52° 13′ 47.1″ N */
export function spelled({ latitude, longitude }: Place) {
  const one = (x: number, [plus, minus]: string) => {
    const tenths = Math.round(Math.abs(x) * 36_000);
    const [d, m] = [Math.floor(tenths / 36_000), Math.floor(tenths / 600) % 60];
    return `${d}° ${m}′ ${((tenths % 600) / 10).toFixed(1)}″ ${x < 0 ? minus : plus}`;
  };
  return `${one(latitude, "NS")}, ${one(longitude, "EW")}`;
}

/** Writes a value the way people read it. */
export function shown(name: string, value: Value): string {
  if (typeof value === "string") return value;
  const round = (x: number) => String(+x.toFixed(6));
  if (Array.isArray(value)) return value.map(round).join(", ");
  if (name === "ExposureTime") return exposure(value);
  if (name === "FNumber") return "f/" + round(value);
  if (/^FocalLength/.test(name)) return round(value) + " mm";
  if (name === "ExposureBiasValue") return round(value) + " EV";
  return round(value);
}
export const exposure = (seconds: number) =>
  seconds > 0 && seconds < 0.4
    ? `1/${Math.round(1 / seconds)} s`
    : `${+seconds.toFixed(1)} s`;
