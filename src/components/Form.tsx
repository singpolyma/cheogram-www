import * as borogove from "borogove";
import DOMPurify from "dompurify";
import {
	Alert,
	Autocomplete,
	Box,
	Button,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Switch,
	FormControl,
	FormControlLabel,
	FormHelperText,
	FormLabel,
	MenuItem,
	Radio,
	RadioGroup,
	IconButton,
	Slider,
	TextField,
	Stack,
	InputAdornment,
} from "@mui/material";
import {
	MaterialReactTable,
	useMaterialReactTable,
} from "material-react-table";
import {
	forwardRef,
	useId,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";

const inputType = (field: borogove.FormField) => {
	if (field.type == "text-private") return "password";
	if (field.datatype == "boolean") return "checkbox";
	if (field.datatype.startsWith("html:")) return field.datatype.slice(5);
	if (field.datatype == "xs:anyURI") return "url";
	if (field.datatype == "xs:dateTime") return "datetime-local";
	if (field.datatype == "xs:date") return "date";
	if (field.datatype == "xs:time") return "time";
	if (
		[
			"xs:byte",
			"xs:decimal",
			"xs:double",
			"xs:int",
			"xs:integer",
			"xs:long",
			"xs:short",
		].includes(field.datatype)
	) {
		if (field.rangeMin && field.rangeMax) return "range";
		return "number";
	}
	return "text";
};

const openOptionValue = (v: borogove.FormOption | string | null): string => {
	if (!v) return "";
	if (typeof v === "string") return v;

	return v.value ?? "";
};

const isDecimal = (field: borogove.FormField) =>
	["xs:decimal", "xs:double"].includes(field.datatype);

const rangeBounds = (field: borogove.FormField) => {
	const min = Number(field.rangeMin);
	const max = Number(field.rangeMax);
	if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
	return { min, max };
};

const SLIDER_DECIMAL_STEP = 0.000001;

const isFillable = (field: borogove.FormField) =>
	field.name !== "" && field.type !== "hidden" && field.type !== "fixed";

const countProceed = (actions: borogove.FormOption[]) =>
	actions.filter((action) => !["cancel", "prev"].includes(action.value)).length;

const flattenFields = (items: borogove.FormItem[]): borogove.FormField[] =>
	items.flatMap((item) => [
		...(item.field ? [item.field] : []),
		...(item.section ? flattenFields(item.section.items()) : []),
	]);

const fillableFields = (section: borogove.FormSection) =>
	flattenFields(section.items()).filter(isFillable);

export const getButtonGridField = (
	section: borogove.FormSection,
	actions: borogove.FormOption[],
): borogove.FormField | null => {
	const fields = fillableFields(section);
	if (fields.length !== 1 || countProceed(actions) > 1) return null;
	const field = fields[0];
	if (field.type === "boolean") return field.value.length === 0 ? field : null;
	if (field.type === "list-single" && field.options.length < 50) return field;
	return null;
};

type FormOption = Omit<borogove.FormOption, "svg"> & {
	svg?: string | null;
};

const OptionIcon = ({ svg, large }: { svg: string; large: boolean }) => {
	const content = useMemo(
		() =>
			DOMPurify.sanitize(svg, {
				USE_PROFILES: { svg: true, svgFilters: true },
			}),
		[svg],
	);

	return (
		<Box
			className={large ? "form-option-icon large" : "form-option-icon"}
			dangerouslySetInnerHTML={{ __html: content }}
		/>
	);
};

const OptionButtonContent = ({
	option,
	large,
}: {
	option: FormOption;
	large: boolean;
}) => {
	const label = option.label || option.value;
	if (!option.svg) return <>{label}</>;

	return (
		<Box className={large ? "form-option-button large" : "form-option-button"}>
			<OptionIcon svg={option.svg} large={large} />
			<Box component="span">{label}</Box>
		</Box>
	);
};

const ButtonGridField = ({
	field,
	onSubmit,
}: {
	field: borogove.FormField;
	onSubmit?: () => void;
}) => {
	const [value, setValue] = useState(field.value[0] ?? "");
	const [open, setOpen] = useState(false);
	const [customValue, setCustomValue] = useState("");
	const hiddenInput = useRef<HTMLInputElement>(null);

	const options: FormOption[] =
		field.type === "boolean"
			? [
					{ label: "No", value: "false" },
					{ label: "Yes", value: "true" },
				]
			: field.options;

	const selectedOption = !value
		? null
		: (options.find((option) => option.value === value) ?? {
				label: value,
				value,
			});

	const submit = (next: string) => {
		setValue(next);
		if (hiddenInput.current) {
			hiddenInput.current.value = next;
			hiddenInput.current.disabled = false;
		}
		onSubmit?.();
	};

	return (
		<>
			<FormControl fullWidth>
				{field.label && <FormLabel>{field.label}</FormLabel>}
				<input
					ref={hiddenInput}
					type="hidden"
					name={field.name}
					value={value}
					disabled={!value}
				/>
				{selectedOption && (
					<>
						<Button
							type="button"
							variant="contained"
							className="form-default-option"
							onClick={() => submit(selectedOption.value)}
						>
							<OptionButtonContent option={selectedOption} large />
						</Button>
						<FormHelperText className="form-text-center">or</FormHelperText>
					</>
				)}
				<Box className="form-button-grid">
					{options
						.filter((option) => option.value !== selectedOption?.value)
						.map((option) => (
							<Button
								key={option.value}
								type="button"
								variant="outlined"
								className="form-button-grid-option"
								onClick={() => submit(option.value)}
							>
								<OptionButtonContent
									option={option}
									large={field.mediaSelector}
								/>
							</Button>
						))}
				</Box>
				{field.open && (
					<Button
						type="button"
						variant="text"
						className="form-option-open"
						onClick={() => {
							setCustomValue(value);
							setOpen(true);
						}}
					>
						other / custom
					</Button>
				)}
				{field.desc && (
					<FormHelperText className="form-text-center">
						{field.desc}
					</FormHelperText>
				)}
			</FormControl>
			<Dialog open={open} onClose={() => setOpen(false)} fullWidth>
				<DialogTitle>{field.label || field.name}</DialogTitle>
				<DialogContent>
					<TextField
						autoFocus
						fullWidth
						margin="dense"
						label={field.desc ?? undefined}
						value={customValue}
						onChange={(e) => setCustomValue(e.target.value)}
					/>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setOpen(false)}>Cancel</Button>
					<Button
						variant="contained"
						onClick={() => {
							setOpen(false);
							submit(customValue);
						}}
					>
						Go
					</Button>
				</DialogActions>
			</Dialog>
		</>
	);
};

const telNumber = (value: string) =>
	value.replace(/^tel:/i, "").replace(/[^\d+]/g, "");

const formatPhoneNumber = (value: string) => {
	const raw = value.replace(/^tel:/i, "").trim();
	const number = telNumber(value);
	if (number.startsWith("+1") && number.length === 12) {
		return `+1 ${number.slice(2, 5)} ${number.slice(5, 8)} ${number.slice(8)}`;
	}
	return raw || value;
};

const resultLink = (
	field: borogove.FormField,
	value: string,
): { href: string; text: string } | null => {
	if (field.type === "jid-single" || field.type === "jid-multi") {
		return {
			href: `xmpp:${encodeURIComponent(value)
				.replace(/%40/g, "@")
				.replace(/%2F/gi, "/")
				.replace(/%2B/g, "+")}`,
			text: value,
		};
	}
	if (field.datatype === "html:tel") {
		const number = telNumber(value);
		if (number)
			return { href: `tel:${number}`, text: formatPhoneNumber(value) };
	}
	if (field.datatype === "xs:anyURI") {
		return { href: value, text: value };
	}
	return null;
};

const ResultValue = ({
	field,
	value,
	inline,
}: {
	field: borogove.FormField;
	value: string;
	inline?: boolean;
}) => {
	const link = resultLink(field, value);
	if (link) {
		return (
			<a href={link.href} className="value">
				{link.text}
			</a>
		);
	}
	return inline ? (
		<span className="value">{value}</span>
	) : (
		<p className="value">{value}</p>
	);
};

const ResultField = forwardRef(
	({ field }: { field: borogove.FormField }, ref) => {
		useImperativeHandle(ref, () => ({ focus: () => {}, value: field.value }), [
			field.value,
		]);

		return (
			<div>
				{field.value.map((value, idx) => (
					<ResultValue key={idx} field={field} value={value} />
				))}
			</div>
		);
	},
);
ResultField.displayName = "ResultField";

const FormField = ({
	field,
	isResult,
}: {
	field: borogove.FormField;
	isResult: boolean;
}) => {
	const [autocompleteValue, setAutocompleteValue] = useState(
		field.value.join("\n"),
	);
	const [multiAutocompleteValue, setMultiAutocompleteValue] = useState(
		field.value,
	);
	const [showPassword, setShowPassword] = useState(false);
	const datalistId = useId();
	const selectId = useId();
	const readOnly = isResult || field.type == "fixed";
	const suffix = field.suffixLabel ? (
		<InputAdornment position="end">{field.suffixLabel}</InputAdornment>
	) : null;

	if (field.type == "boolean") {
		return (
			<FormControl fullWidth>
				<FormControlLabel
					control={
						<Switch
							name={field.name}
							defaultChecked={field.value[0] === "true"}
							disabled={readOnly}
						/>
					}
					label={field.label}
					title={field.desc ?? undefined}
					required={field.required}
				/>
			</FormControl>
		);
	}

	const bounds = rangeBounds(field);
	if (!readOnly && inputType(field) === "range" && bounds) {
		const { min, max } = bounds;
		const initial = Number(field.value[0]);
		const marks = [
			...new Map(
				field.options
					.map((option) => ({
						value: Number(option.value),
						label: option.label ?? option.value ?? "",
					}))
					.filter(
						(mark) =>
							Number.isFinite(mark.value) &&
							mark.value >= min &&
							mark.value <= max,
					)
					.map((mark) => [mark.value, mark] as const),
			).values(),
		].sort((a, b) => a.value - b.value);
		const labelledMarks = marks.length <= 8;

		return (
			<FormControl fullWidth required={field.required}>
				<FormLabel id={selectId}>{field.label}</FormLabel>
				<Slider
					aria-labelledby={selectId}
					name={field.name}
					defaultValue={
						Number.isFinite(initial)
							? Math.min(Math.max(initial, min), max)
							: min
					}
					min={min}
					max={max}
					step={isDecimal(field) ? SLIDER_DECIMAL_STEP : 1}
					marks={
						marks.length > 0
							? marks.map((mark) =>
									labelledMarks ? mark : { value: mark.value },
								)
							: undefined
					}
					valueLabelDisplay="auto"
					valueLabelFormat={(value) => `${value}${field.suffixLabel ?? ""}`}
					getAriaValueText={(value) => `${value}${field.suffixLabel ?? ""}`}
					sx={{ mt: 2 }}
				/>
				{field.desc && <FormHelperText>{field.desc}</FormHelperText>}
			</FormControl>
		);
	}

	const multiple = field.type === "list-multi";
	if (
		!readOnly &&
		["list-single", "list-multi"].includes(field.type) &&
		field.open
	) {
		const value = field.value.join("\n");
		return multiple ? (
			<>
				{multiAutocompleteValue.map((value, idx) => (
					<input key={idx} name={field.name} type="hidden" value={value} />
				))}
				<Autocomplete<borogove.FormOption | string, true, false, true>
					fullWidth
					freeSolo
					multiple
					handleHomeEndKeys
					forcePopupIcon
					autoSelect
					defaultValue={
						field.options.filter((o) => field.value.includes(o.value ?? "")) ??
						field.value
					}
					options={field.options}
					onChange={(e, newValue) =>
						setMultiAutocompleteValue(newValue.map(openOptionValue))
					}
					renderInput={(params) => (
						<TextField
							{...params}
							label={field.label}
							InputProps={{
								...params.InputProps,
								endAdornment: (
									<>
										{suffix}
										{params.InputProps.endAdornment}
									</>
								),
							}}
						/>
					)}
				/>
			</>
		) : (
			<>
				<input name={field.name} type="hidden" value={autocompleteValue} />
				<Autocomplete<borogove.FormOption | string, false, false, true>
					fullWidth
					freeSolo
					handleHomeEndKeys
					forcePopupIcon
					autoSelect
					defaultValue={field.options.find((o) => o.value === value) ?? value}
					options={field.options}
					onChange={(e, newValue) => {
						if (typeof newValue === "string") {
							const o = field.options.find((o) => o.label === newValue);
							// Sometimes it sends us the label even if it matches a selection?
							if (o) newValue = o;
						}
						setAutocompleteValue(openOptionValue(newValue));
					}}
					renderInput={(params) => (
						<TextField
							{...params}
							label={field.label}
							InputProps={{
								...params.InputProps,
								endAdornment: (
									<>
										{suffix}
										{params.InputProps.endAdornment}
									</>
								),
							}}
						/>
					)}
				/>
			</>
		);
	}

	if (
		!readOnly &&
		field.type === "list-single" &&
		field.options.length <= 5 &&
		field.value.length < 1
	) {
		return (
			<FormControl fullWidth required={field.required}>
				<FormLabel id={selectId}>{field.label}</FormLabel>
				<RadioGroup
					aria-labelledby={selectId}
					aria-describedby={field.desc ? datalistId : undefined}
					name={field.name}
					defaultValue={field.value[0] ?? ""}
				>
					{field.options.map((option) => (
						<FormControlLabel
							key={option.value}
							value={option.value}
							control={
								<Radio slotProps={{ input: { required: field.required } }} />
							}
							label={option.label ?? option.value}
						/>
					))}
				</RadioGroup>
				{suffix}
				{field.desc && (
					<FormHelperText id={datalistId}>{field.desc}</FormHelperText>
				)}
			</FormControl>
		);
	}

	if (multiple) {
		// Terrible hack: https://github.com/mui/material-ui/issues/48678
		setTimeout(() => {
			const el = document.querySelector(
				`#${CSS.escape(selectId)} ~ input.MuiSelect-nativeInput`,
			);
			if (el) el.parentNode?.removeChild(el);
		}, 200);
	}
	return (
		<>
			<TextField
				slots={readOnly ? { htmlInput: ResultField } : {}}
				label={field.label}
				helperText={field.desc}
				name={field.name}
				defaultValue={multiple ? field.value : field.value.join("\n")}
				fullWidth
				multiline={field.type == "text-multi" || field.value.length > 1}
				required={field.required}
				type={showPassword ? "text" : inputType(field)}
				select={!readOnly && ["list-single", "list-multi"].includes(field.type)}
				onChange={(e) => {
					const value = e.target.value;
					setMultiAutocompleteValue(Array.isArray(value) ? value : [value]);
				}}
				slotProps={{
					htmlInput: {
						multiple: ["list-multi", "text-multi"].includes(field.type),
						inputMode: field.datatype === "jid" ? "email" : undefined,
						pattern: field.regex ?? undefined,
						step:
							inputType(field) === "number" && isDecimal(field)
								? "any"
								: undefined,
						min: field.rangeMin ?? undefined,
						max: field.rangeMax ?? undefined,
						list: datalistId,
						field: field,
					},
					select: {
						multiple,
						id: selectId,
					},
					input: {
						readOnly,
						endAdornment: (
							<>
								{suffix}
								{field.type == "text-private" ? (
									<InputAdornment position="end">
										<IconButton
											title={
												showPassword
													? "Hide the password"
													: "Display the password"
											}
											onClick={() => setShowPassword((show) => !show)}
											edge="end"
										>
											{showPassword ? <VisibilityOff /> : <Visibility />}
										</IconButton>
									</InputAdornment>
								) : null}
							</>
						),
					},
				}}
			>
				{["list-single", "list-multi"].includes(field.type) &&
					field.options.map((option) => (
						<MenuItem key={option.value} value={option.value ?? undefined}>
							{option.label ?? option.value}
						</MenuItem>
					))}
			</TextField>
			{!["list-single", "list-multi"].includes(field.type) && (
				<datalist id={datalistId}>
					{field.options.map((option) => (
						<option key={option.value} value={option.value ?? undefined}>
							{option.label ?? option.value}
						</option>
					))}
				</datalist>
			)}
			{multiple &&
				multiAutocompleteValue.map((value, idx) => (
					<input key={idx} name={field.name} type="hidden" value={value} />
				))}
		</>
	);
};

export const FormTable = ({
	header,
	rows,
}: {
	header: borogove.FormField[];
	rows: borogove.FormField[][];
}) => {
	"use no memo";

	// have to use no memo or MaterialReactTable breaks
	// So we memo manually here

	const autocomplete = "autocomplete" as const;

	const columns = useMemo(
		() =>
			header.map((field) => ({
				id: field.name,
				header: field.label ?? field.name,
				filterVariant: autocomplete,
				accessorFn: (row: borogove.FormField[]) =>
					row.find((f) => f.name == field.name)?.value?.join("\n"),
				Cell: ({ cell }: { cell: { getValue: () => unknown } }) => (
					<ResultValue
						field={field}
						value={String(cell.getValue() ?? "")}
						inline
					/>
				),
			})),
		[header],
	);

	// max height required for sticky header
	const table = useMaterialReactTable({
		columns,
		data: rows,
		enableBottomToolbar: false,
		enableClickToCopy: true,
		enableFacetedValues: true,
		enablePagination: false,
		enableStickyHeader: true,
		enableDensityToggle: false,
		initialState: { density: "compact" },
		muiTableContainerProps: { sx: { maxHeight: "calc(100vh - 21em)" } },
	});

	return <MaterialReactTable table={table} />;
};

export const FormSection = ({
	section,
	isResult,
	buttonGridField,
	onSubmit,
}: {
	section: borogove.FormSection;
	isResult?: boolean;
	buttonGridField?: string | null;
	onSubmit?: () => void;
}) => {
	return (
		<section>
			<Stack spacing={2}>
				{section.title() && <h1>{section.title()}</h1>}
				{section.items().map((item) => (
					<>
						{item.text && item.status === "success" && (
							<Alert severity="success">{item.text}</Alert>
						)}
						{item.text && item.status === "info" && (
							<Alert severity="info">{item.text}</Alert>
						)}
						{item.text && item.status === "warn" && (
							<Alert severity="warning">{item.text}</Alert>
						)}
						{item.text && item.status === "error" && (
							<Alert severity="error">{item.text}</Alert>
						)}
						{item.text && !item.status && <p>{item.text}</p>}
						{item.field &&
							(item.field.name === buttonGridField ? (
								<ButtonGridField field={item.field} onSubmit={onSubmit} />
							) : (
								<FormField field={item.field} isResult={isResult ?? false} />
							))}
						{item.tableHeader && item.tableRows && (
							<FormTable header={item.tableHeader} rows={item.tableRows} />
						)}
						{item.section && (
							<FormSection
								section={item.section}
								isResult={isResult ?? false}
								buttonGridField={buttonGridField}
								onSubmit={onSubmit}
							/>
						)}
					</>
				))}
			</Stack>
		</section>
	);
};
