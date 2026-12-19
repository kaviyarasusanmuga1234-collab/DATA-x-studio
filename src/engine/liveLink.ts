import {
  applyOptimalTableSizes,
  arrangeTablesStepByStep,
  getWorkflowStepRank,
  resolveTableOverlaps,
} from './layoutUtils';
import { TABLE_COLOR_PRESETS } from './schemaPresets';
import {
  CellValue,
  ColumnDataType,
  ColumnSchema,
  DatabaseProject,
  LivePageFieldMapping,
  LivePageLinkConfig,
  TableRow,
  TableSchema,
} from '../types/schema';

export interface LivePagePresetField {
  fieldName: string;
  label: string;
  inputType: 'text' | 'email' | 'password' | 'number' | 'textarea';
  dataType: ColumnDataType;
  required: boolean;
  isUnique?: boolean;
  defaultSample?: string;
}

export interface LivePagePreset {
  id: string;
  pageTitle: string;
  pageSlug: string;
  suggestedTableName: string;
  description: string;
  submitLabel: string;
  fields: LivePagePresetField[];
}

export const LIVE_PAGE_PRESETS: LivePagePreset[] = [
  {
    id: 'login',
    pageTitle: 'Login Page',
    pageSlug: '/login',
    suggestedTableName: 'Login_Sessions',
    description: 'Authenticate users via email & password and store live sign-in records.',
    submitLabel: 'Sign In & Save to Database',
    fields: [
      {
        fieldName: 'email',
        label: 'Email Address',
        inputType: 'email',
        dataType: 'VARCHAR(255)',
        required: true,
        isUnique: true,
        defaultSample: 'customer@shop.com',
      },
      {
        fieldName: 'password',
        label: 'Password',
        inputType: 'password',
        dataType: 'VARCHAR(255)',
        required: true,
        defaultSample: '',
      },
      {
        fieldName: 'username',
        label: 'Display Name (Optional)',
        inputType: 'text',
        dataType: 'VARCHAR(100)',
        required: false,
        defaultSample: '',
      },
    ],
  },
  {
    id: 'register',
    pageTitle: 'Sign Up / User Registration',
    pageSlug: '/register',
    suggestedTableName: 'Users',
    description: 'Create new customer/user accounts directly in your Users table.',
    submitLabel: 'Create Account & Store Row',
    fields: [
      {
        fieldName: 'full_name',
        label: 'Full Name',
        inputType: 'text',
        dataType: 'VARCHAR(255)',
        required: true,
      },
      {
        fieldName: 'email',
        label: 'Email',
        inputType: 'email',
        dataType: 'VARCHAR(255)',
        required: true,
        isUnique: true,
      },
      {
        fieldName: 'phone',
        label: 'Phone Number',
        inputType: 'text',
        dataType: 'VARCHAR(100)',
        required: false,
        isUnique: true,
      },
      {
        fieldName: 'password',
        label: 'Password',
        inputType: 'password',
        dataType: 'VARCHAR(255)',
        required: true,
      },
    ],
  },
  {
    id: 'product',
    pageTitle: 'Product Entry Page',
    pageSlug: '/products/new',
    suggestedTableName: 'Products',
    description: 'Add products with pricing, GST, and details straight into your catalog table.',
    submitLabel: 'Save Product to Database',
    fields: [
      {
        fieldName: 'product_name',
        label: 'Product Name',
        inputType: 'text',
        dataType: 'VARCHAR(255)',
        required: true,
      },
      {
        fieldName: 'rate',
        label: 'Price / Rate',
        inputType: 'number',
        dataType: 'DECIMAL(10,2)',
        required: true,
      },
      {
        fieldName: 'gst',
        label: 'GST %',
        inputType: 'text',
        dataType: 'VARCHAR(100)',
        required: false,
      },
      {
        fieldName: 'details_description',
        label: 'Details & Description',
        inputType: 'textarea',
        dataType: 'TEXT',
        required: false,
      },
    ],
  },
  {
    id: 'contact',
    pageTitle: 'Contact / Lead Form',
    pageSlug: '/contact',
    suggestedTableName: 'Customer_Inquiries',
    description: 'Capture live user messages or form leads straight into a table.',
    submitLabel: 'Send & Store Submission',
    fields: [
      {
        fieldName: 'full_name',
        label: 'Your Name',
        inputType: 'text',
        dataType: 'VARCHAR(255)',
        required: true,
      },
      {
        fieldName: 'email',
        label: 'Email Address',
        inputType: 'email',
        dataType: 'VARCHAR(255)',
        required: true,
      },
      {
        fieldName: 'message',
        label: 'Message',
        inputType: 'textarea',
        dataType: 'TEXT',
        required: true,
      },
    ],
  },
];

export function parseHtmlFormFields(html: string): LivePagePresetField[] {
  const fields: LivePagePresetField[] = [];
  const seen = new Set<string>();
  const tagRegex = /<(input|textarea|select)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(html)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[2];
    const typeMatch = attrs.match(/\btype\s*=\s*["']?([a-zA-Z0-9_-]+)/i);
    const rawType = typeMatch ? typeMatch[1].toLowerCase() : 'text';
    if (['submit', 'button', 'reset', 'hidden'].includes(rawType)) continue;

    const nameMatch = attrs.match(/\b(?:name|id)\s*=\s*["']([^"']+)["']/i);
    if (!nameMatch) continue;
    const fieldName = nameMatch[1].trim().replace(/[^a-zA-Z0-9_]+/g, '_').toLowerCase();
    if (!fieldName || seen.has(fieldName)) continue;
    seen.add(fieldName);

    const placeholderMatch = attrs.match(/\bplaceholder\s*=\s*["']([^"']+)["']/i);
    const label =
      placeholderMatch?.[1]?.trim() ||
      fieldName.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

    const inputType: LivePagePresetField['inputType'] =
      tag === 'textarea'
        ? 'textarea'
        : rawType === 'password'
          ? 'password'
          : rawType === 'email' || fieldName.includes('email')
            ? 'email'
            : rawType === 'number' || /(price|rate|qty|quantity|amount|age|gpa)/i.test(fieldName)
              ? 'number'
              : 'text';

    const dataType: ColumnDataType =
      inputType === 'textarea'
        ? 'TEXT'
        : inputType === 'number'
          ? 'DECIMAL(10,2)'
          : 'VARCHAR(255)';

    fields.push({
      fieldName,
      label,
      inputType,
      dataType,
      required: /\brequired\b/i.test(attrs) || fieldName === 'email' || fieldName === 'password',
      isUnique: /^(email|username|phone|sku)$/i.test(fieldName),
    });
  }

  return fields;
}

function findMatchingColumn(columns: ColumnSchema[], fieldName: string): ColumnSchema | undefined {
  const target = fieldName.trim().toLowerCase();
  const exact = columns.find((c) => c.name.trim().toLowerCase() === target);
  if (exact) return exact;

  // Common semantic aliases (e.g. password -> password_hash, username -> student_name/full_name)
  if (target === 'password') {
    return columns.find((c) => /(password|pass_hash|password_hash|secret)/i.test(c.name));
  }
  if (target === 'email') {
    return columns.find((c) => /(email|mail)/i.test(c.name));
  }
  if (target === 'full_name' || target === 'username') {
    return columns.find((c) => /(full_name|username|student_name|customer_name|name)/i.test(c.name));
  }
  return undefined;
}

export interface AutoLinkOptions {
  pageTitle: string;
  pageSlug: string;
  targetTableId: string; // pass '__create_new__' to create a new table automatically
  newTableName?: string;
  fields: LivePagePresetField[];
}

export function autoLinkPageToTable(
  project: DatabaseProject,
  options: AutoLinkOptions
): {
  project: DatabaseProject;
  linkConfig: LivePageLinkConfig;
  tableId: string;
} {
  const cleanTitle = options.pageTitle.trim() || 'Linked Page';
  const cleanSlug = options.pageSlug.trim() || '/linked-page';
  let tables = project.tables.map((t) => ({
    ...t,
    columns: t.columns.map((c) => ({ ...c })),
    rows: t.rows.map((r) => ({ ...r, values: { ...r.values } })),
  }));

  let targetTable = tables.find((t) => t.id === options.targetTableId);
  const now = Date.now();

  if (!targetTable) {
    const preset = TABLE_COLOR_PRESETS[tables.length % TABLE_COLOR_PRESETS.length];
    const baseName =
      options.newTableName?.trim() ||
      cleanTitle.replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '') ||
      'Linked_Page_Data';

    const pkCol: ColumnSchema = {
      id: `col_link_pk_${now}`,
      name: 'id',
      dataType: 'INT',
      isPrimaryKey: true,
      isForeignKey: false,
      isUnique: true,
      isNotNull: true,
      isAutoIncrement: true,
      isIndexed: true,
    };

    const maxRightX = tables.reduce((maxX, t) => Math.max(maxX, t.position.x + (t.width || 400)), 0);
    const baseY = tables.length > 0 ? tables[0].position.y : 120;
    const newTblId = `tbl_link_${now}`;
    targetTable = {
      id: newTblId,
      name: baseName,
      position: { x: tables.length > 0 ? maxRightX + 64 : 80, y: baseY },
      width: 420,
      bgColor: preset.bgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textAlign: 'left',
      showRowsOnCanvas: true,
      pageRoute: cleanSlug,
      stepOrder: getWorkflowStepRank(baseName),
      columns: [pkCol],
      rows: [],
    };
    tables.push(targetTable);
  }

  const fieldMappings: LivePageFieldMapping[] = [];

  options.fields.forEach((f, idx) => {
    let matchedCol = findMatchingColumn(targetTable!.columns, f.fieldName);
    if (!matchedCol) {
      const colName = f.fieldName === 'password' ? 'password_hash' : f.fieldName;
      matchedCol = {
        id: `col_link_${now}_${idx}`,
        name: colName,
        dataType: f.dataType,
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: Boolean(f.isUnique),
        isNotNull: Boolean(f.required),
        isAutoIncrement: false,
        isIndexed: Boolean(f.isUnique),
      };
      targetTable!.columns.push(matchedCol);
    }

    fieldMappings.push({
      fieldName: f.fieldName,
      label: f.label,
      inputType: f.inputType,
      required: f.required,
      columnId: matchedCol.id,
      columnName: matchedCol.name,
    });
  });

  // Add created_at timestamp column if table came from a blank page creation
  if (!targetTable.columns.some((c) => c.name.toLowerCase() === 'created_at')) {
    targetTable.columns.push({
      id: `col_link_ts_${now}`,
      name: 'created_at',
      dataType: 'DATETIME',
      isPrimaryKey: false,
      isForeignKey: false,
      isUnique: false,
      isNotNull: false,
      isAutoIncrement: false,
      isIndexed: false,
    });
  }

  targetTable.pageRoute = cleanSlug;
  targetTable.showRowsOnCanvas = true;

  tables = arrangeTablesStepByStep(applyOptimalTableSizes(tables), project.relationships, 64);

  const linkConfig: LivePageLinkConfig = {
    id: `link_${now}`,
    pageTitle: cleanTitle,
    pageSlug: cleanSlug,
    tableId: targetTable.id,
    tableName: targetTable.name,
    fields: fieldMappings,
    linkedAt: new Date().toISOString(),
  };

  const existingLinks = (project.liveLinks ?? []).filter((l) => l.tableId !== targetTable!.id);

  return {
    project: {
      ...project,
      tables,
      liveLinks: [linkConfig, ...existingLinks],
    },
    linkConfig,
    tableId: targetTable.id,
  };
}

export function buildLiveRowFromSubmission(
  table: TableSchema,
  linkConfig: LivePageLinkConfig,
  formValues: Record<string, string>
): { ok: true; row: TableRow } | { ok: false; error: string } {
  for (const field of linkConfig.fields) {
    const raw = (formValues[field.fieldName] ?? '').trim();
    if (field.required && !raw) {
      return { ok: false, error: `${field.label} is required.` };
    }
  }

  const values: Record<string, CellValue> = {};

  for (const col of table.columns) {
    if (col.isPrimaryKey && col.isAutoIncrement) {
      const numericVals = table.rows
        .map((r) => Number(r.values[col.id]))
        .filter((n) => Number.isFinite(n));
      const nextId = numericVals.length > 0 ? Math.max(...numericVals) + 1 : 1;
      values[col.id] = nextId;
      continue;
    }

    if (col.name.toLowerCase() === 'created_at' || col.name.toLowerCase() === 'last_login') {
      values[col.id] = new Date().toISOString().slice(0, 19).replace('T', ' ');
      continue;
    }

    const mappedField = linkConfig.fields.find((f) => f.columnId === col.id);
    if (mappedField) {
      const rawVal = (formValues[mappedField.fieldName] ?? '').trim();
      if (!rawVal) {
        values[col.id] = null;
      } else if (mappedField.inputType === 'number') {
        const num = Number(rawVal);
        values[col.id] = Number.isFinite(num) ? num : rawVal;
      } else if (mappedField.inputType === 'password') {
        // Store a non-plaintext visual indicator / lightweight demo hash
        values[col.id] = `enc_${btoa(rawVal).slice(0, 12)}`;
      } else {
        values[col.id] = rawVal;
      }
      continue;
    }

    values[col.id] = col.isNotNull ? (col.dataType === 'INT' ? 1 : 'active') : null;
  }

  return {
    ok: true,
    row: {
      id: `row_live_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      values,
    },
  };
}

export interface LiveOrderInput {
  customerName: string;
  customerEmail: string;
  productId?: string | number;
  productName?: string;
  unitPrice?: number;
  quantity: number;
}

export function linkEntireProjectToDatabase(project: DatabaseProject): {
  project: DatabaseProject;
  ordersTableId: string;
  linkedTablesCount: number;
} {
  let working: DatabaseProject = {
    ...project,
    isTotalProjectLinked: true,
    tables: project.tables.map((t) => ({
      ...t,
      showRowsOnCanvas: true,
      columns: t.columns.map((c) => ({ ...c })),
      rows: t.rows.map((r) => ({ ...r, values: { ...r.values } })),
    })),
    liveLinks: [...(project.liveLinks ?? [])],
  };

  // Ensure Orders table exists if project has Products or Users/Login tables, or always provision Orders for e-commerce tracking
  let ordersTable = working.tables.find((t) => /(^orders$|order|cart|checkout)/i.test(t.name));
  const usersTable = working.tables.find((t) => /(^users$|^customers$|user|customer)/i.test(t.name));
  const productsTable = working.tables.find((t) => /(^products$|product|bag|item|catalog)/i.test(t.name));
  const loginTable = working.tables.find((t) => /(login|signin|auth|session)/i.test(t.name));

  if (!ordersTable) {
    const presetRes = autoLinkPageToTable(working, {
      pageTitle: 'E-Commerce Checkout & Orders',
      pageSlug: '/checkout',
      targetTableId: '__create_new__',
      newTableName: 'Orders',
      fields: [
        { fieldName: 'customer_name', label: 'Customer Name', inputType: 'text', dataType: 'VARCHAR(255)', required: true },
        { fieldName: 'customer_email', label: 'Customer Email', inputType: 'email', dataType: 'VARCHAR(255)', required: true },
        { fieldName: 'product_name', label: 'Product', inputType: 'text', dataType: 'VARCHAR(255)', required: true },
        { fieldName: 'quantity', label: 'Quantity', inputType: 'number', dataType: 'INT', required: true },
        { fieldName: 'total_amount', label: 'Total Amount', inputType: 'number', dataType: 'DECIMAL(10,2)', required: true },
      ],
    });
    working = { ...presetRes.project, isTotalProjectLinked: true };
    ordersTable = working.tables.find((t) => t.id === presetRes.tableId)!;
  } else {
    const existingOrdersLink = (working.liveLinks ?? []).some((l) => l.tableId === ordersTable!.id);
    if (!existingOrdersLink) {
      const orderCols = ordersTable.columns;
      const fields: LivePagePresetField[] = orderCols
        .filter((c) => !(c.isPrimaryKey && c.isAutoIncrement) && c.name.toLowerCase() !== 'created_at')
        .map((c) => ({
          fieldName: c.name,
          label: c.name.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
          inputType: /(int|decimal|float|qty|quantity|amount|price|rate|id$)/i.test(`${c.dataType} ${c.name}`)
            ? 'number'
            : c.name.toLowerCase().includes('email')
              ? 'email'
              : 'text',
          dataType: c.dataType,
          required: c.isNotNull,
          isUnique: c.isUnique,
        }));
      const linked = autoLinkPageToTable(working, {
        pageTitle: `${ordersTable.name} Live Endpoint`,
        pageSlug: ordersTable.pageRoute || '/checkout',
        targetTableId: ordersTable.id,
        fields:
          fields.length > 0
            ? fields
            : [{ fieldName: 'total_amount', label: 'Total Amount', inputType: 'number', dataType: 'DECIMAL(10,2)', required: true }],
      });
      working = { ...linked.project, isTotalProjectLinked: true };
    }
  }

  // Link Login, Users, and Products automatically if present and not yet linked
  const extraTargets: Array<{ tbl: TableSchema | undefined; title: string; slug: string }> = [
    { tbl: loginTable, title: 'Project Login Endpoint', slug: '/login' },
    { tbl: usersTable, title: 'Users Profile Endpoint', slug: '/users' },
    { tbl: productsTable, title: 'Products Catalog Endpoint', slug: '/products' },
  ];

  for (const item of extraTargets) {
    if (!item.tbl) continue;
    const already = (working.liveLinks ?? []).some((l) => l.tableId === item.tbl!.id);
    if (already) continue;
    const fields: LivePagePresetField[] = item.tbl.columns
      .filter((c) => !(c.isPrimaryKey && c.isAutoIncrement) && c.name.toLowerCase() !== 'created_at')
      .slice(0, 6)
      .map((c) => ({
        fieldName: c.name,
        label: c.name.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
        inputType: c.name.toLowerCase().includes('password')
          ? 'password'
          : c.name.toLowerCase().includes('email')
            ? 'email'
            : /(int|decimal|float|rate|price|amount)/i.test(`${c.dataType} ${c.name}`)
              ? 'number'
              : 'text',
        dataType: c.dataType,
        required: c.isNotNull,
        isUnique: c.isUnique,
      }));
    const linked = autoLinkPageToTable(working, {
      pageTitle: item.title,
      pageSlug: item.tbl.pageRoute || item.slug,
      targetTableId: item.tbl.id,
      fields,
    });
    working = { ...linked.project, isTotalProjectLinked: true };
  }

  working = {
    ...working,
    tables: resolveTableOverlaps(working.tables, ordersTable.id, 56),
    isTotalProjectLinked: true,
  };

  return {
    project: working,
    ordersTableId: ordersTable.id,
    linkedTablesCount: (working.liveLinks ?? []).length,
  };
}

export function createLiveOrderSubmission(
  project: DatabaseProject,
  input: LiveOrderInput
): {
  ok: true;
  project: DatabaseProject;
  ordersTableId: string;
  row: TableRow;
  summary: string;
} | { ok: false; error: string } {
  const email = input.customerEmail.trim();
  const name = input.customerName.trim() || 'Store Customer';
  const qty = Math.max(1, Math.floor(Number(input.quantity) || 1));
  if (!email) {
    return { ok: false, error: 'Customer email is required to place a live order.' };
  }

  const linked = project.isTotalProjectLinked ? project : linkEntireProjectToDatabase(project).project;
  const ordersTable = linked.tables.find((t) => /(^orders$|order|cart|checkout)/i.test(t.name));
  if (!ordersTable) {
    return { ok: false, error: 'Orders table could not be located.' };
  }

  const productsTable = linked.tables.find((t) => /(^products$|product|bag|item|catalog)/i.test(t.name));
  const usersTable = linked.tables.find((t) => /(^users$|^customers$|user|customer)/i.test(t.name));

  let resolvedProductId: CellValue = input.productId ?? 1;
  let resolvedProductName = input.productName?.trim() || 'Featured Product';
  let resolvedUnitPrice = Number(input.unitPrice) || 999;

  if (productsTable && productsTable.rows.length > 0) {
    const prodPkCol = productsTable.columns.find((c) => c.isPrimaryKey) ?? productsTable.columns[0];
    const prodNameCol = productsTable.columns.find((c) => /(product_name|name|title)/i.test(c.name));
    const prodPriceCol = productsTable.columns.find((c) => /(rate|price|amount|cost)/i.test(c.name));
    const matchedRow =
      productsTable.rows.find((r) => String(r.values[prodPkCol.id]) === String(input.productId)) ??
      productsTable.rows[0];
    if (matchedRow) {
      resolvedProductId = matchedRow.values[prodPkCol.id] ?? 1;
      if (prodNameCol && matchedRow.values[prodNameCol.id]) {
        resolvedProductName = String(matchedRow.values[prodNameCol.id]);
      }
      if (prodPriceCol && Number.isFinite(Number(matchedRow.values[prodPriceCol.id]))) {
        resolvedUnitPrice = Number(matchedRow.values[prodPriceCol.id]);
      }
    }
  }

  let resolvedUserId: CellValue = 1;
  if (usersTable && usersTable.rows.length > 0) {
    const userPkCol = usersTable.columns.find((c) => c.isPrimaryKey) ?? usersTable.columns[0];
    const userEmailCol = usersTable.columns.find((c) => /email/i.test(c.name));
    const matchedUser =
      (userEmailCol &&
        usersTable.rows.find((r) => String(r.values[userEmailCol.id] ?? '').toLowerCase() === email.toLowerCase())) ||
      usersTable.rows[0];
    if (matchedUser && userPkCol) {
      resolvedUserId = matchedUser.values[userPkCol.id] ?? 1;
    }
  }

  const totalAmount = Math.round(resolvedUnitPrice * qty * 100) / 100;
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const values: Record<string, CellValue> = {};

  for (const col of ordersTable.columns) {
    const low = col.name.toLowerCase();
    if (col.isPrimaryKey && col.isAutoIncrement) {
      const nums = ordersTable.rows.map((r) => Number(r.values[col.id])).filter((n) => Number.isFinite(n));
      values[col.id] = nums.length > 0 ? Math.max(...nums) + 1 : 101;
    } else if (low === 'user_id' || low === 'customer_id') {
      values[col.id] = resolvedUserId;
    } else if (low === 'product_id' || low === 'item_id') {
      values[col.id] = resolvedProductId;
    } else if (low.includes('customer_name') || low === 'full_name') {
      values[col.id] = name;
    } else if (low.includes('email')) {
      values[col.id] = email;
    } else if (low.includes('product_name') || low === 'item_name') {
      values[col.id] = resolvedProductName;
    } else if (low.includes('qty') || low.includes('quantity')) {
      values[col.id] = qty;
    } else if (low.includes('total') || low.includes('amount') || low.includes('price')) {
      values[col.id] = totalAmount;
    } else if (low === 'status' || low === 'order_status') {
      values[col.id] = 'PLACED';
    } else if (low === 'created_at' || low === 'order_date') {
      values[col.id] = nowStr;
    } else {
      values[col.id] = col.isNotNull ? (col.dataType === 'INT' ? 1 : 'LIVE') : null;
    }
  }

  const newRow: TableRow = {
    id: `row_order_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    values,
  };

  const nextTables = linked.tables.map((t) =>
    t.id === ordersTable.id ? { ...t, showRowsOnCanvas: true, rows: [...t.rows, newRow] } : t
  );

  return {
    ok: true,
    project: {
      ...linked,
      isTotalProjectLinked: true,
      tables: nextTables,
    },
    ordersTableId: ordersTable.id,
    row: newRow,
    summary: `Order placed by ${name} (${email}) — ${qty}x ${resolvedProductName} (Total: ${totalAmount})`,
  };
}

