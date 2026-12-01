export const defaults = Object.freeze({
  concept: "perla", size: 1024, yaw: 0, pitch: 0, gaze: Object.freeze([0, 0]), blink: 0, breath: 0,
});

function numeric(value, name, min, max) {
  const number = Number(value);
  if (value.trim() === "" || !Number.isFinite(number) || number < min || number > max) {
    throw new Error(`--${name} requiere un número entre ${min} y ${max}.`);
  }
  return number;
}

export function pose(options = {}) {
  const result = { ...defaults };
  if (options.concept !== undefined) {
    if (!["perla", "vidrio", "ceramica"].includes(options.concept)) {
      throw new Error("--concept admite perla, vidrio o ceramica.");
    }
    result.concept = options.concept;
  }
  for (const [key, min, max] of [
    ["size", 16, 2048], ["yaw", -Math.PI, Math.PI], ["pitch", -Math.PI / 2, Math.PI / 2],
    ["blink", 0, 1], ["breath", -1, 1],
  ]) {
    if (options[key] !== undefined) result[key] = numeric(options[key], key, min, max);
  }
  if (!Number.isInteger(result.size)) throw new Error("--size requiere un entero.");
  if (options.gaze !== undefined) {
    const coordinates = options.gaze.split(",");
    if (coordinates.length !== 2) throw new Error("--gaze requiere x,y.");
    result.gaze = coordinates.map((value) => numeric(value, "gaze", -1, 1));
  }
  return result;
}
