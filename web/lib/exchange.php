<?php
declare(strict_types=1);

const PACKING_IMPORT_BYTES = 4 * 1024 * 1024;
const PACKING_CSV_HEADER = ['type', 'list_index', 'category_index', 'list', 'category', 'name', 'quantity', 'packed', 'note'];

function exchangeFields(mixed $value, array $allowed, string $where): array
{
    if (!$value instanceof stdClass || array_diff(array_keys(get_object_vars($value)), $allowed)) {
        throw new RequestError("$where: Unbekannte Felder oder ungültiges Objekt.", 422);
    }
    return get_object_vars($value);
}

function exchangeArray(mixed $value, string $where): array
{
    if (!is_array($value)) {
        throw new RequestError("$where: Erwartet wird ein Array.", 422);
    }
    return $value;
}

function readPackingJson(string $content, int &$missing): array
{
    try {
        $root = exchangeFields(json_decode($content, false, 16, JSON_THROW_ON_ERROR), ['schemaVersion', 'lists'], 'JSON');
    } catch (JsonException) {
        throw new RequestError('Die Datei enthält kein gültiges JSON.', 422);
    }
    if (($root['schemaVersion'] ?? null) !== 1) {
        throw new RequestError('Unterstützt wird JSON mit schemaVersion 1.', 422);
    }
    $lists = [];
    foreach (exchangeArray($root['lists'] ?? null, 'lists') as $listIndex => $rawList) {
        $listPath = 'Liste ' . ($listIndex + 1);
        $source = exchangeFields($rawList, ['name', 'categories'], $listPath);
        $list = ['name' => packingName($source['name'] ?? null, $listPath), 'categories' => []];
        foreach (exchangeArray($source['categories'] ?? null, "$listPath – categories") as $groupIndex => $rawGroup) {
            $groupPath = "$listPath, Gruppe " . ($groupIndex + 1);
            $group = exchangeFields($rawGroup, ['name', 'items'], $groupPath);
            $category = ['name' => packingName($group['name'] ?? null, $groupPath), 'items' => []];
            foreach (exchangeArray($group['items'] ?? null, "$groupPath – items") as $itemIndex => $rawItem) {
                $itemPath = "$groupPath, Artikel " . ($itemIndex + 1);
                $item = exchangeFields($rawItem, ['name', 'quantity', 'packed', 'note'], $itemPath);
                $hasStatus = array_key_exists('packed', $item);
                $missing += $hasStatus ? 0 : 1;
                $category['items'][] = [
                    'name' => packingName($item['name'] ?? null, $itemPath),
                    'quantity' => packingQuantity($item['quantity'] ?? null, "$itemPath – Menge"),
                    'packed' => $hasStatus && packingBoolean($item['packed'], "$itemPath – Packstatus"),
                    'note' => packingNote(array_key_exists('note', $item) ? $item['note'] : '', "$itemPath – Notiz"),
                ];
            }
            $list['categories'][] = $category;
        }
        $lists[] = $list;
    }
    return $lists;
}

function packingCsvRows(string $content): Generator
{
    $length = strlen($content);
    $position = 0;
    $line = 1;
    while ($position < $length) {
        $row = [];
        do {
            if (($content[$position] ?? '') === '"') {
                $start = ++$position;
                do {
                    $end = strpos($content, '"', $position);
                    if ($end === false) {
                        throw new RequestError("CSV-Datensatz $line: Fehlendes Anführungszeichen.", 422);
                    }
                    $position = $end + 1;
                    if (($content[$position] ?? '') !== '"') {
                        break;
                    }
                    $position++;
                } while (true);
                $row[] = str_replace('""', '"', substr($content, $start, $end - $start));
            } else {
                $size = strcspn($content, ",\r\n\"", $position);
                $row[] = substr($content, $position, $size);
                $position += $size;
            }
            if (count($row) > count(PACKING_CSV_HEADER)) {
                throw new RequestError("CSV-Datensatz $line: Zu viele Spalten.", 422);
            }
            $separator = $content[$position] ?? '';
            if ($separator === ',') {
                $position++;
            }
        } while ($separator === ',');
        if ($separator === "\r" && ($content[$position + 1] ?? '') === "\n") {
            $position++;
        }
        if ($separator === "\r" || $separator === "\n") {
            $position++;
        } elseif ($separator !== '') {
            throw new RequestError("CSV-Datensatz $line: Ungültige Anführungszeichen oder Spaltentrennung.", 422);
        }
        yield $line++ => $row;
    }
}

function csvSafeText(string $text): string
{
    // Quote spreadsheet formulas and preserve literal leading apostrophes.
    return preg_match("/\\A(?:'|[\\s\\p{Z}\\x{FEFF}]*[=+@-]|[\\t\\r\\n])/u", $text) ? "'" . $text : $text;
}

function csvOriginalText(string $text): string
{
    if (str_starts_with($text, "'")) {
        $original = substr($text, 1);
        if (csvSafeText($original) === $text) {
            return $original;
        }
    }
    return $text;
}

function readPackingCsv(string $content, int &$missing): array
{
    $lists = [];
    $list = 0;
    $group = 0;
    $header = false;
    foreach (packingCsvRows($content) as $line => $row) {
        $path = "CSV-Datensatz $line";
        if ($line === 1) {
            if ($row !== PACKING_CSV_HEADER) {
                throw new RequestError('CSV-Kopfzeile: Erwartet wird ' . implode(',', PACKING_CSV_HEADER) . '.', 422);
            }
            $header = true;
            continue;
        }
        if ($row === ['']) {
            continue;
        }
        if (count($row) !== count(PACKING_CSV_HEADER)) {
            throw new RequestError("$path: Falsche Spaltenzahl.", 422);
        }
        [$type, $listNumber, $groupNumber, $listName, $groupName, $name, $quantity, $packed, $note] = $row;
        $listName = csvOriginalText($listName);
        $groupName = csvOriginalText($groupName);
        if ($type === 'list' && $listNumber === (string) ($list + 1) && $groupNumber === ''
            && $groupName === '' && $name === '' && $quantity === '' && $packed === '' && $note === '') {
            $lists[$list++] = ['name' => packingName($listName, $path), 'categories' => []];
            $group = 0;
        } elseif ($type === 'category' && $list > 0 && $listNumber === (string) $list
            && $listName === $lists[$list - 1]['name'] && $groupNumber === (string) ($group + 1)
            && $name === '' && $quantity === '' && $packed === '' && $note === '') {
            $lists[$list - 1]['categories'][$group++] = ['name' => packingName($groupName, $path), 'items' => []];
        } elseif ($type === 'item' && $list > 0 && $group > 0 && $listNumber === (string) $list
            && $listName === $lists[$list - 1]['name'] && $groupNumber === (string) $group
            && $groupName === $lists[$list - 1]['categories'][$group - 1]['name']) {
            if (!preg_match('/\A[0-9]{1,10}\z/', $quantity) || !in_array($packed, ['', '0', '1'], true)) {
                throw new RequestError("$path: Ungültige Menge oder ungültiger Packstatus.", 422);
            }
            $missing += $packed === '' ? 1 : 0;
            $lists[$list - 1]['categories'][$group - 1]['items'][] = [
                'name' => packingName(csvOriginalText($name), $path), 'quantity' => packingQuantity((int) $quantity, $path), 'packed' => $packed === '1',
                'note' => packingNote(csvOriginalText($note), "$path – Notiz"),
            ];
        } else {
            throw new RequestError("$path: Ungültiger Zeilentyp, falsche Reihenfolge oder nicht leere Zusatzspalten.", 422);
        }
    }
    if (!$header) {
        throw new RequestError('Die CSV-Datei ist leer.', 422);
    }
    return $lists;
}

function packingImport(array $data): array
{
    $content = $data['content'] ?? null;
    $format = $data['format'] ?? null;
    if (!is_string($content) || !in_array($format, ['json', 'csv'], true)) {
        throw new RequestError('Bitte eine JSON- oder CSV-Datei auswählen.', 422);
    }
    if (strlen($content) > PACKING_IMPORT_BYTES) {
        throw new RequestError('Die Datei darf höchstens 4 MiB groß sein.', 413);
    }
    if (!preg_match('//u', $content)) {
        throw new RequestError('Die Datei muss UTF-8 verwenden.', 422);
    }
    if (str_starts_with($content, "\xef\xbb\xbf")) {
        $content = substr($content, 3);
    }
    $reset = packingBoolean($data['reset'] ?? false);
    $missing = 0;
    $lists = $format === 'json' ? readPackingJson($content, $missing) : readPackingCsv($content, $missing);
    if (!$lists) {
        throw new RequestError('Die Datei enthält keine Listen.', 422);
    }
    $receipt = hash('sha256', $format . ':' . (int) $reset . ':' . $content);
    return [$lists, $reset, $missing, $receipt];
}

function packingPreview(array $lists, bool $reset): array
{
    $preview = [];
    foreach ($lists as $list) {
        $groups = [];
        foreach ($list['categories'] as $group) {
            $packed = $reset ? 0 : count(array_filter($group['items'], static fn ($item) => $item['packed']));
            $groups[] = [
                'name' => $group['name'], 'total' => count($group['items']), 'packed' => $packed,
                'items' => array_map(static fn ($item) => [
                    'name' => $item['name'], 'quantity' => $item['quantity'], 'packed' => !$reset && $item['packed'],
                ], $group['items']),
            ];
        }
        $preview[] = ['name' => $list['name'], 'groups' => $groups];
    }
    return $preview;
}

function exchangeList(array $list): array
{
    return ['name' => $list['name'], 'categories' => array_map(static fn ($group) => [
        'name' => $group['name'],
        'items' => array_map(static fn ($item) => [
            'name' => $item['name'], 'quantity' => $item['quantity'], 'packed' => $item['packed'], 'note' => $item['note'],
        ], $group['items']),
    ], $list['categories'])];
}

function writePackingCsv($stream, array $lists): void
{
    fputcsv($stream, PACKING_CSV_HEADER, ',', '"', '', "\r\n");
    foreach ($lists as $listIndex => $list) {
        $number = $listIndex + 1;
        $listName = csvSafeText($list['name']);
        fputcsv($stream, ['list', $number, '', $listName, '', '', '', '', ''], ',', '"', '', "\r\n");
        foreach ($list['categories'] as $groupIndex => $group) {
            $groupNumber = $groupIndex + 1;
            $groupName = csvSafeText($group['name']);
            fputcsv($stream, ['category', $number, $groupNumber, $listName, $groupName, '', '', '', ''],
                ',', '"', '', "\r\n");
            foreach ($group['items'] as $item) {
                fputcsv($stream, ['item', $number, $groupNumber, $listName, $groupName, csvSafeText($item['name']),
                    $item['quantity'], (int) $item['packed'], csvSafeText($item['note'])], ',', '"', '', "\r\n");
            }
        }
    }
}
