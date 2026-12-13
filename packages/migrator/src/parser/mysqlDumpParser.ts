export type SqlCellValue = string | number | null;
export type SqlRow = Record<string, SqlCellValue>;

export interface ParsedTableStats {
  tableName: string;
  insertStatements: number;
  rowCount: number;
}

export interface ParsedMysqlDump {
  tables: Map<string, SqlRow[]>;
  stats: ParsedTableStats[];
}

const INSERT_HEADER_RE =
  /^INSERT\s+INTO\s+`([^`]+)`\s*\(([^)]+)\)\s*VALUES\s*/i;

/**
 * Parses a phpMyAdmin / mysqldump SQL file using a character-level finite-state
 * tuple parser so escaped quotes, newlines inside strings, NULLs, and multi-row
 * INSERT batches are decoded accurately.
 */
export function parseMysqlDump(sqlContent: string): ParsedMysqlDump {
  const tables = new Map<string, SqlRow[]>();
  const statsMap = new Map<string, ParsedTableStats>();

  let i = 0;
  const len = sqlContent.length;

  while (i < len) {
    // Skip whitespace
    while (i < len && isWhitespace(sqlContent.charCodeAt(i))) {
      i++;
    }
    if (i >= len) break;

    // Skip single-line comments: -- ... or # ...
    if (
      (sqlContent[i] === '-' && sqlContent[i + 1] === '-') ||
      sqlContent[i] === '#'
    ) {
      while (i < len && sqlContent[i] !== '\n') {
        i++;
      }
      continue;
    }

    // Skip block comments: /* ... */
    if (sqlContent[i] === '/' && sqlContent[i + 1] === '*') {
      const end = sqlContent.indexOf('*/', i + 2);
      i = end === -1 ? len : end + 2;
      continue;
    }

    // Check for INSERT INTO at current position
    const remainingSlice = sqlContent.slice(i, i + 2048);
    const headerMatch = INSERT_HEADER_RE.exec(remainingSlice);

    if (!headerMatch || !headerMatch[1] || !headerMatch[2]) {
      // Advance to the end of the current statement (outside strings/comments)
      i = skipStatement(sqlContent, i);
      continue;
    }

    const tableName = headerMatch[1];
    const columns = headerMatch[2]
      .split(',')
      .map((col) => col.trim().replace(/^`|`$/g, ''));

    i += headerMatch[0].length;

    let stat = statsMap.get(tableName);
    if (!stat) {
      stat = { tableName, insertStatements: 0, rowCount: 0 };
      statsMap.set(tableName, stat);
    }
    stat.insertStatements++;

    let rows = tables.get(tableName);
    if (!rows) {
      rows = [];
      tables.set(tableName, rows);
    }

    // Parse tuples `(v1, v2, ...), (...);`
    while (i < len) {
      while (i < len && isWhitespace(sqlContent.charCodeAt(i))) {
        i++;
      }
      if (i >= len) break;

      const ch = sqlContent[i];
      if (ch === ';') {
        i++;
        break;
      }
      if (ch === ',') {
        i++;
        continue;
      }
      if (ch !== '(') {
        throw new Error(
          `Expected '(' in VALUES for table \`${tableName}\` at offset ${i}, got '${ch ?? ''}'`,
        );
      }

      i++; // consume '('
      const values: SqlCellValue[] = [];

      while (i < len) {
        while (i < len && isWhitespace(sqlContent.charCodeAt(i))) {
          i++;
        }
        if (i >= len) {
          throw new Error(
            `Unexpected EOF while parsing tuple for table \`${tableName}\``,
          );
        }

        if (sqlContent[i] === ')') {
          i++;
          break;
        }

        if (sqlContent[i] === "'") {
          const parsedStr = readQuotedString(sqlContent, i);
          values.push(parsedStr.value);
          i = parsedStr.nextIndex;
        } else {
          const parsedToken = readUnquotedToken(sqlContent, i);
          values.push(parsedToken.value);
          i = parsedToken.nextIndex;
        }

        while (i < len && isWhitespace(sqlContent.charCodeAt(i))) {
          i++;
        }
        if (sqlContent[i] === ',') {
          i++;
        } else if (sqlContent[i] === ')') {
          i++;
          break;
        } else {
          throw new Error(
            `Expected ',' or ')' after value in table \`${tableName}\` at offset ${i}, got '${sqlContent[i] ?? ''}'`,
          );
        }
      }

      if (values.length !== columns.length) {
        throw new Error(
          `Column count mismatch in table \`${tableName}\`: expected ${columns.length}, got ${values.length}`,
        );
      }

      const row: SqlRow = {};
      for (let c = 0; c < columns.length; c++) {
        const colName = columns[c]!;
        row[colName] = values[c] ?? null;
      }
      rows.push(row);
      stat.rowCount++;
    }
  }

  return {
    tables,
    stats: Array.from(statsMap.values()),
  };
}

function readQuotedString(
  sql: string,
  startIdx: number,
): { value: string; nextIndex: number } {
  let i = startIdx + 1; // skip opening quote
  const len = sql.length;
  let out = '';
  let chunkStart = i;

  while (i < len) {
    const ch = sql[i];
    if (ch === '\\') {
      if (i > chunkStart) {
        out += sql.slice(chunkStart, i);
      }
      const next = sql[i + 1];
      switch (next) {
        case '0':
          out += '\0';
          break;
        case 'b':
          out += '\b';
          break;
        case 'n':
          out += '\n';
          break;
        case 'r':
          out += '\r';
          break;
        case 't':
          out += '\t';
          break;
        case 'Z':
          out += '\x1a';
          break;
        case "'":
          out += "'";
          break;
        case '"':
          out += '"';
          break;
        case '\\':
          out += '\\';
          break;
        default:
          out += next ?? '';
          break;
      }
      i += 2;
      chunkStart = i;
      continue;
    }

    if (ch === "'") {
      if (i > chunkStart) {
        out += sql.slice(chunkStart, i);
      }
      return { value: out, nextIndex: i + 1 };
    }

    i++;
  }

  throw new Error(`Unterminated string literal starting at offset ${startIdx}`);
}

function readUnquotedToken(
  sql: string,
  startIdx: number,
): { value: SqlCellValue; nextIndex: number } {
  let i = startIdx;
  const len = sql.length;
  while (
    i < len &&
    sql[i] !== ',' &&
    sql[i] !== ')' &&
    !isWhitespace(sql.charCodeAt(i))
  ) {
    i++;
  }

  const raw = sql.slice(startIdx, i).trim();
  if (raw.toUpperCase() === 'NULL') {
    return { value: null, nextIndex: i };
  }
  if (/^-?\d+$/.test(raw)) {
    const num = Number(raw);
    return {
      value: Number.isSafeInteger(num) ? num : raw,
      nextIndex: i,
    };
  }
  if (/^-?\d+\.\d+$/.test(raw)) {
    return { value: Number(raw), nextIndex: i };
  }
  return { value: raw, nextIndex: i };
}

function skipStatement(sql: string, startIdx: number): number {
  let i = startIdx;
  const len = sql.length;
  while (i < len) {
    const ch = sql[i];
    if (ch === "'") {
      i = readQuotedString(sql, i).nextIndex;
      continue;
    }
    if (ch === '`') {
      const end = sql.indexOf('`', i + 1);
      i = end === -1 ? len : end + 1;
      continue;
    }
    if (ch === ';') {
      return i + 1;
    }
    i++;
  }
  return len;
}

function isWhitespace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}
