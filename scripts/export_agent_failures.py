"""Export the reviewed ABB failure fields from the source workbook."""

import argparse
import csv
from pathlib import Path
from tempfile import NamedTemporaryFile

import openpyxl


WEBSITE = Path(__file__).resolve().parents[1]
COLUMNS = (
    'Agent', 'Scenario', 'input', 'expect behavior', 'Abnormal behavior',
    'root cause', 'symptom', 'error type(origin)',
)


def read_cases(source):
    workbook = openpyxl.load_workbook(source, read_only=True, data_only=True, keep_links=False)
    try:
        sheet = workbook['zhifeng-review']
        rows = sheet.values
        headings = [str(value or '').strip().casefold() for value in next(rows, ())]
        positions = []
        for column in COLUMNS:
            key = column.casefold()
            if headings.count(key) != 1:
                raise ValueError(f'{sheet.title} must contain one {column!r} column')
            positions.append(headings.index(key))

        cases = []
        for number, row in enumerate(rows, start=2):
            cells = [row[index] if index < len(row) else None for index in positions]
            values = tuple('' if cell is None else str(cell) for cell in cells)
            if not any(value.strip() for value in values):
                continue
            if not values[0].strip():
                raise ValueError(f'{sheet.title} row {number} has no Agent')
            cases.append((values[0].strip(), *values[1:]))
        return cases
    finally:
        workbook.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('workbook', nargs='?', type=Path,
                        default=WEBSITE.parent / 'ABB-UI' / 'ABB_data collection.xlsx')
    args = parser.parse_args()
    cases = read_cases(args.workbook)
    output = WEBSITE / 'src/data/agent-failures.csv'
    file = NamedTemporaryFile(mode='w', encoding='utf-8', newline='', dir=output.parent,
                              delete=False)
    temporary = Path(file.name)
    try:
        with file:
            writer = csv.writer(file)
            writer.writerow(COLUMNS)
            writer.writerows(cases)
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    print(f'Exported {len(cases)} cases from {len({case[0] for case in cases})} agents.')


if __name__ == '__main__':
    main()
