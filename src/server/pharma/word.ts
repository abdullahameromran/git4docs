import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import { unzipSync } from 'fflate';
import mammoth from 'mammoth';

export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function check(
  value: unknown,
  message: string,
  status = 400,
): asserts value {
  if (!value) throw new Problem(message, status);
}
export async function word(
  title: string,
  code: string,
  department: string,
  edit = 0,
) {
  const sections = [
    [
      '1. Purpose',
      'Define the scope and responsibilities for ' +
        title.toLowerCase() +
        ' in the ' +
        department +
        ' department.',
    ],
    [
      '2. Scope',
      'This document applies to trained personnel working at the North Campus facility.',
    ],
    [
      '3. Responsibilities',
      'The document owner maintains the current instructions. Quality Assurance reviews changes and authorizes release.',
    ],
    [
      '4. Procedure',
      edit === 0
        ? 'Enter the proposed instructions here for independent review.'
        : 'Record the area, date and operator in the controlled log. Verify the current document number before use.' +
          (edit > 1
            ? ' Route discrepancies to the shift supervisor for review.'
            : ''),
    ],
    [
      '5. Records',
      'Retain completed records in the designated quality archive.' +
        (edit > 2
          ? ' Include the associated batch reference.' +
            (edit > 3 ? ' Confirm document dates at the annual review.' : '')
          : ''),
    ],
  ];
  return Packer.toBuffer(
    new Document({
      creator: 'Qualis DMS',
      title,
      sections: [
        {
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text:
                    code +
                    '    /    ' +
                    department.toUpperCase() +
                    '    /    DEMO ONLY',
                  bold: true,
                  color: '285ACB',
                  size: 20,
                }),
              ],
            }),
            new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
            ...sections.flatMap(([heading, body]) => [
              new Paragraph({ text: heading, heading: HeadingLevel.HEADING_2 }),
              new Paragraph({
                text: body,
                spacing: { after: 160, before: 80 },
              }),
            ]),
          ],
        },
      ],
    }),
  );
}
export async function inspect(buffer: Buffer) {
  check(buffer.length <= 5 * 1024 * 1024, 'Maximum file size is 5 MB.');
  try {
    let total = 0,
      n = 0;
    const entries = unzipSync(buffer, {
      filter: (f) => {
        total += f.originalSize;
        check(
          ++n <= 800 &&
            total <= 20 * 1024 * 1024 &&
            !/vbaProject|embeddings\/|(^|\/)\.\.\/|\\/i.test(f.name),
          'Unsupported or oversized Word package.',
        );
        return true;
      },
    });
    check(
      entries['word/document.xml'] && entries['[Content_Types].xml'],
      'Select a valid .docx file.',
    );
    for (const [name, bytes] of Object.entries(entries)) {
      if (name.endsWith('.rels'))
        check(
          !/TargetMode\s*=\s*["']External/i.test(Buffer.from(bytes).toString()),
          'Remove external links from this DOCX before upload.',
        );
    }
    const result = await mammoth.extractRawText({ buffer });
    check(
      result.value.length < 250000,
      'The document exceeds the preview limit.',
    );
    return result.value.trim();
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(
      'This Word file could not be read. Use an unencrypted .docx file.',
    );
  }
}
