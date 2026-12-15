// backend/scripts/generate-synthetic-pdfs.ts ->	Generates synthetic PDFs for testing document extraction and ingestion.

import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { mkdir } from "node:fs/promises";

const output = path.resolve("worker/tests/fixtures/synthetic");

async function generate(
  filename: string,
  title: string,
  sections: Array<{ heading: string; paragraphs: string[] }>,
  table?: string[],
): Promise<void> {
  const filePath = path.join(output, filename);
  const pdf = new PDFDocument({ size: "A4", margin: 54 });
  const stream = createWriteStream(filePath);
  pdf.pipe(stream);

  pdf.fontSize(20).font("Helvetica-Bold").text(title);
  pdf.moveDown();
  pdf
    .fontSize(9)
    .font("Helvetica")
    .text(`DocLens synthetic test document | ${filename}`);
  pdf.moveDown(2);

  for (const section of sections) {
    pdf.fontSize(14).font("Helvetica-Bold").text(section.heading);
    pdf.moveDown(0.5);

    for (const paragraph of section.paragraphs) {
      pdf.fontSize(10).font("Helvetica").text(paragraph, {
        align: "left",
        lineGap: 3,
      });
      pdf.moveDown();
    }
  }

  if (table) {
    pdf.addPage();
    pdf.fontSize(14).font("Helvetica-Bold").text("Schedule: Reference Table");
    pdf.moveDown();
    pdf.font("Courier").fontSize(8);
    for (const row of table) {
      pdf.text(row);
    }
  }

  pdf.end();
  await new Promise<void>((resolve, reject) => {
    stream.on("finish", resolve);
    stream.on("error", reject);
  });
}

const policyParagraph =
  "Employees must submit leave requests through the internal HR portal. " +
  "Managers review requests based on team coverage, applicable law, and " +
  "available leave balances. Approved requests are recorded in the employee " +
  "leave ledger. Exceptions require written approval from Human Resources.";

const manualParagraph =
  "The operations team must verify the equipment identifier before beginning " +
  "maintenance. Record the inspection result, the operator, and the date in " +
  "the maintenance register. If a safety issue is found, stop the procedure, " +
  "isolate the equipment, and notify the shift supervisor.";

const reportParagraph =
  "The reporting period showed steady improvement in service reliability. " +
  "The team reviewed incidents, customer feedback, operating costs, and " +
  "delivery performance. Figures in this report are illustrative test data " +
  "and should not be interpreted as actual business results.";

const sections = (heading: string, paragraph: string) =>
  Array.from({ length: 5 }, (_, index) => ({
    heading: `${heading} ${index + 1}`,
    paragraphs: [
      paragraph,
      paragraph,
      `Additional guidance for section ${index + 1}: retain supporting records, ` +
        "document material changes, and escalate unresolved exceptions to the " +
        "responsible department. This information is included to exercise " +
        "multi-page extraction, page-aware chunking, and retrieval.",
    ],
  }));

async function main(): Promise<void> {
  await mkdir(output, { recursive: true });

  await generate(
    "employee-policy.pdf",
    "Employee Leave and Attendance Policy",
    sections("Policy", policyParagraph),
  );

  await generate(
    "operations-manual.pdf",
    "Equipment Operations and Maintenance Manual",
    sections("Procedure", manualParagraph),
  );

  await generate(
    "quarterly-performance-report.pdf",
    "Quarterly Operations Performance Report",
    sections("Performance Review", reportParagraph),
  );

  await generate(
    "benefits-schedule-table.pdf",
    "Employee Benefits and Allowances Schedule",
    sections("Schedule Notes", policyParagraph),
    [
      "BENEFIT             | ELIGIBILITY          | ANNUAL LIMIT",
      "--------------------|----------------------|-------------",
      "Annual leave        | All full-time staff  | 30 days",
      "Sick leave          | All employees        | 12 days",
      "Learning allowance  | After probation      | INR 25000",
      "Travel allowance    | Approved travel      | INR 40000",
      "Wellness allowance  | All full-time staff  | INR 10000",
    ],
  );

  console.log(`Generated four synthetic PDFs in ${output}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
