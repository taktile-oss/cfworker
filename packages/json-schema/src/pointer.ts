export function encodePointer(p: string): string {
  // encodeURI leaves "#" unchanged, but RFC 3986 does not allow it within a
  // fragment and RFC 6901 requires JSON Pointer data outside that grammar to
  // be percent-encoded.
  return encodeURITotal(escapePointer(p)).replace(/#/g, '%23');
}

function percentEncodeByte(byte: number): string {
  return `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
}

function encodeTotal(text: string, encode: (text: string) => string): string {
  try {
    return encode(text);
  } catch {
    // A lone surrogate: `encodeURI` and `encodeURIComponent` throw for a
    // string that is not well-formed. Encode it as the three bytes its code
    // unit takes in UTF-8, so that different keys keep different pointers.
    let encoded = '';
    for (const character of text) {
      const code = character.charCodeAt(0);
      encoded +=
        character.length === 1 && code >= 0xd800 && code <= 0xdfff
          ? percentEncodeByte(0xe0 | (code >> 12)) +
            percentEncodeByte(0x80 | ((code >> 6) & 0x3f)) +
            percentEncodeByte(0x80 | (code & 0x3f))
          : encode(character);
    }
    return encoded;
  }
}

/** `encodeURI` that does not throw for a string with a lone surrogate. */
export function encodeURITotal(text: string): string {
  return encodeTotal(text, encodeURI);
}

/** `encodeURIComponent` that does not throw for a lone surrogate. */
export function encodeURIComponentTotal(text: string): string {
  return encodeTotal(text, encodeURIComponent);
}

const ENCODED_SURROGATE = /%ED%([AB][0-9A-F])%([89AB][0-9A-F])/gi;

/**
 * `decodeURIComponent` that also decodes what {@link encodeURITotal} writes
 * for a lone surrogate. Returns `undefined` for text that cannot be decoded.
 */
export function decodeURIComponentTotal(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    try {
      return text
        .split(ENCODED_SURROGATE)
        .map((part, index, parts) => {
          if (index % 3 === 0) {
            return decodeURIComponent(part);
          }
          if (index % 3 === 2) {
            return '';
          }
          const high = parseInt(part, 16);
          const low = parseInt(parts[index + 1]!, 16);
          return String.fromCharCode(
            0xd000 | ((high & 0x3f) << 6) | (low & 0x3f)
          );
        })
        .join('');
    } catch {
      return undefined;
    }
  }
}

export function escapePointer(p: string): string {
  return p.replace(/~/g, '~0').replace(/\//g, '~1');
}
