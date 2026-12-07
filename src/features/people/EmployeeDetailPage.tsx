import { PageHeader, StatusBadge } from "../../components/shared/WorkspaceUI";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Link, useParams } from "react-router";
import { z } from "zod";
import { useCurrentUser } from "../auth/api";
import {
  endAssignment,
  getApprovers,
  getAssignments,
  getEmployee,
  getEmployees,
  getLookups,
  lookupKey,
  peopleKey,
  saveAssignment,
  type Employee,
  type Lookup,
} from "./api";
import { EmployeeForm } from "./EmployeeForm";
import { EmployeePhoto } from "./EmployeePhoto";
import { Field, PeopleError } from "./shared";

type Kind = "employment" | "manager" | "approver";
function formatInterval(from: string, to: string | null) {
  return `${from} → ${to ? `${to} (exclusive)` : "ongoing"}`;
}
export function EmployeeDetailPage() {
  const { id } = useParams();
  const client = useQueryClient();
  const { data: user } = useCurrentUser();
  const query = useQuery({
    queryKey: [...peopleKey, "employee", id],
    queryFn: ({ signal }) => getEmployee(id!, signal),
    enabled: !!id,
  });
  const [editing, setEditing] = useState(false);
  if (query.isPending) return <p role="status">Loading employee…</p>;
  if (query.isError)
    return (
      <>
        <Link to="/app/employees" className="underline">
          Back to employees
        </Link>
        <PeopleError error={query.error} />
        <button
          type="button"
          className="secondary-button mt-4"
          onClick={() => {
            setEditing(false);
            void client.invalidateQueries({ queryKey: peopleKey });
          }}
        >
          Reload record
        </button>
      </>
    );
  const employee = query.data;
  const canEdit = !!user?.permissions.includes("employees.update");
  return (
    <>
      <PageHeader
        eyebrow="Employee profile"
        title={employee.firstName + " " + employee.lastName}
        description={employee.employeeCode}
        back={{ to: "/app/employees", label: "Back to employees" }}
        actions={
          <>
            <StatusBadge value={employee.status} />
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setEditing(false);
                void client.invalidateQueries({ queryKey: peopleKey });
              }}
            >
              Reload record
            </button>
          </>
        }
      />
      {editing ? (
        <EmployeeForm
          key={employee.version}
          employee={employee}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <section className="auth-panel mt-6" aria-labelledby="employee-profile">
          <div className="flex items-center justify-between gap-4">
            <h2 id="employee-profile" className="text-xl font-semibold">
              Employee profile
            </h2>
            {canEdit && (
              <button
                className="secondary-button"
                type="button"
                onClick={() => setEditing(true)}
              >
                Edit employee
              </button>
            )}
          </div>
          <dl className="mt-5 grid gap-5 sm:grid-cols-2">
            {[
              ["Work email", employee.workEmail],
              ["Phone", employee.phone ?? "Not available in this view"],
              ["Joining date", employee.joiningDate],
              ["Last working day", employee.leavingDate ?? "Not set"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="field-label">{label}</dt>
                <dd className="mt-1 break-all">{value}</dd>
              </div>
            ))}
          </dl>
          {employee.emergencyContact && (
            <div className="mt-6 border-t border-stone-200 pt-5">
              <h3 className="font-semibold">Emergency contact</h3>
              <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <dt className="field-label">Contact name</dt>
                  <dd className="mt-1">{employee.emergencyContact.name}</dd>
                </div>
                <div>
                  <dt className="field-label">Relationship</dt>
                  <dd className="mt-1">
                    {employee.emergencyContact.relationship}
                  </dd>
                </div>
                <div>
                  <dt className="field-label">Contact phone</dt>
                  <dd className="mt-1">{employee.emergencyContact.phone}</dd>
                </div>
              </dl>
            </div>
          )}
        </section>
      )}
      {(canEdit || user?.employeeId === employee.id) && (
        <EmployeePhoto
          key={`${user?.id}-${employee.id}-${employee.version}`}
          employee={employee}
          canEdit={canEdit}
        />
      )}
      <EmploymentAssignments employee={employee} canEdit={canEdit} />
    </>
  );
}

function EmploymentAssignments({
  employee,
  canEdit,
}: {
  employee: Employee;
  canEdit: boolean;
}) {
  const assignments = useQuery({
    queryKey: [...peopleKey, "assignments", employee.id],
    queryFn: ({ signal }) => getAssignments(employee.id, signal),
  });
  const departments = useQuery({
    queryKey: lookupKey("departments"),
    queryFn: ({ signal }) => getLookups("departments", signal),
  });
  const designations = useQuery({
    queryKey: lookupKey("designations"),
    queryFn: ({ signal }) => getLookups("designations", signal),
  });
  const locations = useQuery({
    queryKey: lookupKey("locations"),
    queryFn: ({ signal }) => getLookups("locations", signal),
  });
  const [adding, setAdding] = useState<Kind | null>(null);
  const [ending, setEnding] = useState<{
    kind: Kind;
    id: string;
    from: string;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const name = (items: Lookup[] | undefined, id: string) =>
    items?.find((item) => item.id === id)?.name ?? id;
  const updated = () => {
    setAdding(null);
    setEnding(null);
    setNotice("Assignment saved.");
  };
  return (
    <section className="mt-8" aria-labelledby="assignment-title">
      <h2 id="assignment-title" className="text-2xl font-semibold">
        Employment and reporting history
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-stone-600">
        Date intervals include the start date and exclude the end date. A later
        assignment closes an ongoing predecessor; overlapping intervals are
        rejected.
      </p>
      {notice && (
        <p role="status" className="mt-4 text-emerald-900">
          {notice}
        </p>
      )}
      {canEdit && (
        <div className="mt-5 flex flex-wrap gap-3">
          {(["employment", "manager", "approver"] as const).map((kind) => (
            <button
              type="button"
              className="secondary-button"
              key={kind}
              onClick={() => {
                setAdding(kind);
                setEnding(null);
                setNotice("");
              }}
            >
              Add{" "}
              {kind === "employment"
                ? "employment record"
                : kind === "manager"
                  ? "reporting manager"
                  : "approver"}
            </button>
          ))}
        </div>
      )}
      {adding && (
        <AssignmentForm
          key={`${adding}-${employee.version}`}
          kind={adding}
          employee={employee}
          departments={departments.data ?? []}
          designations={designations.data ?? []}
          locations={locations.data ?? []}
          onSaved={updated}
          onCancel={() => setAdding(null)}
        />
      )}
      {ending && (
        <EndForm
          key={`${ending.id}-${employee.version}`}
          employee={employee}
          target={ending}
          onSaved={updated}
          onCancel={() => setEnding(null)}
        />
      )}
      {assignments.isPending && (
        <p className="mt-5" role="status">
          Loading assignments…
        </p>
      )}
      {[assignments, departments, designations, locations].map(
        (query, index) =>
          query.isError && <PeopleError key={index} error={query.error} />,
      )}
      {assignments.data && (
        <div className="mt-6 space-y-6">
          <History
            title="Employment records"
            items={assignments.data.employment}
            render={(item) =>
              `${name(departments.data, item.departmentId)} · ${name(designations.data, item.designationId)} · ${name(locations.data, item.workLocationId)} · ${item.employmentType}`
            }
            onEnd={
              canEdit
                ? (item) => {
                    setAdding(null);
                    setEnding({
                      kind: "employment",
                      id: item.id,
                      from: item.effectiveFrom,
                    });
                  }
                : undefined
            }
          />
          <History
            title="Reporting managers"
            items={assignments.data.managers}
            render={(item) =>
              `Manager employee reference: ${item.managerEmployeeId}`
            }
            onEnd={
              canEdit
                ? (item) => {
                    setAdding(null);
                    setEnding({
                      kind: "manager",
                      id: item.id,
                      from: item.effectiveFrom,
                    });
                  }
                : undefined
            }
          />
          <History
            title="Approvers"
            items={assignments.data.approvers}
            render={(item) =>
              `${item.requestKind === "Leave" ? "Leave" : "Attendance correction"} · Approver account reference: ${item.approverUserId}`
            }
            onEnd={
              canEdit
                ? (item) => {
                    setAdding(null);
                    setEnding({
                      kind: "approver",
                      id: item.id,
                      from: item.effectiveFrom,
                    });
                  }
                : undefined
            }
          />
        </div>
      )}
    </section>
  );
}

type Interval = {
  id: string;
  effectiveFrom: string;
  effectiveTo: string | null;
};
function History<T extends Interval>({
  title,
  items,
  render,
  onEnd,
}: {
  title: string;
  items: T[];
  render: (item: T) => string;
  onEnd?: (item: T) => void;
}) {
  return (
    <section className="auth-panel !p-5" aria-label={title}>
      <h3 className="text-lg font-semibold">{title}</h3>
      {items.length ? (
        <ul className="mt-3 divide-y divide-stone-200">
          {items.map((item) => (
            <li
              className="flex flex-wrap items-center justify-between gap-4 py-4"
              key={item.id}
            >
              <div>
                <p className="break-all text-sm">{render(item)}</p>
                <p className="mt-2 text-sm text-stone-600">
                  {formatInterval(item.effectiveFrom, item.effectiveTo)}
                </p>
              </div>
              {onEnd && !item.effectiveTo && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => onEnd(item)}
                >
                  End assignment
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-stone-600">No assignments recorded.</p>
      )}
    </section>
  );
}

const assignmentSchema = z
  .object({
    effectiveFrom: z.iso.date("Enter an effective start date."),
    effectiveTo: z.union([z.literal(""), z.iso.date()]),
    departmentId: z.string(),
    designationId: z.string(),
    workLocationId: z.string(),
    employmentType: z.string().trim().max(40),
    managerEmployeeId: z.string(),
    approverUserId: z.string(),
    requestKind: z.enum(["Leave", "AttendanceCorrection"]),
  })
  .refine(
    (value) => !value.effectiveTo || value.effectiveTo > value.effectiveFrom,
    {
      path: ["effectiveTo"],
      message: "End date must be after the start date.",
    },
  );
type AssignmentValues = z.infer<typeof assignmentSchema>;
function AssignmentForm({
  kind,
  employee,
  departments,
  designations,
  locations,
  onSaved,
  onCancel,
}: {
  kind: Kind;
  employee: Employee;
  departments: Lookup[];
  designations: Lookup[];
  locations: Lookup[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors },
  } = useForm<AssignmentValues>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: {
      effectiveFrom: "",
      effectiveTo: "",
      departmentId: "",
      designationId: "",
      workLocationId: "",
      employmentType: "",
      managerEmployeeId: "",
      approverUserId: "",
      requestKind: "Leave",
    },
  });
  const requestKind = useWatch({ control, name: "requestKind" });
  const candidates = useQuery({
    queryKey: [...peopleKey, "manager-candidates", search],
    queryFn: ({ signal }) =>
      getEmployees(
        {
          scope: "all",
          search,
          status: "Active",
          departmentId: "",
          page: 1,
          pageSize: 100,
        },
        signal,
      ),
    enabled: kind === "manager",
  });
  const approvers = useQuery({
    queryKey: [...peopleKey, "approver-candidates", requestKind, search],
    queryFn: ({ signal }) => getApprovers(search, requestKind, signal),
    enabled: kind === "approver",
  });
  const mutation = useMutation({
    mutationFn: (values: AssignmentValues) => {
      const common = {
        version: employee.version,
        effectiveFrom: values.effectiveFrom,
        effectiveTo: values.effectiveTo || null,
      };
      const body =
        kind === "employment"
          ? {
              ...common,
              departmentId: values.departmentId,
              designationId: values.designationId,
              workLocationId: values.workLocationId,
              employmentType: values.employmentType,
            }
          : kind === "manager"
            ? { ...common, managerEmployeeId: values.managerEmployeeId }
            : {
                ...common,
                approverUserId: values.approverUserId,
                requestKind: values.requestKind,
              };
      return saveAssignment(employee.id, kind, body);
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: peopleKey });
      onSaved();
    },
  });
  function submit(values: AssignmentValues) {
    const required =
      kind === "employment"
        ? ([
            "departmentId",
            "designationId",
            "workLocationId",
            "employmentType",
          ] as const)
        : kind === "manager"
          ? (["managerEmployeeId"] as const)
          : (["approverUserId"] as const);
    let valid = true;
    for (const field of required)
      if (!values[field]) {
        setError(field, { message: "Select or enter a value." });
        valid = false;
      }
    if (valid) mutation.mutate(values);
  }
  const lookupSelect = (
    field: "departmentId" | "designationId" | "workLocationId",
    label: string,
    items: Lookup[],
  ) => (
    <Field
      label={label}
      htmlFor={`assignment-${field}`}
      error={errors[field]?.message}
    >
      <select
        className="text-input"
        id={`assignment-${field}`}
        {...register(field)}
      >
        <option value="">Select…</option>
        {items
          .filter((item) => item.isActive)
          .map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
      </select>
    </Field>
  );
  return (
    <form className="auth-panel mt-5 space-y-5" onSubmit={handleSubmit(submit)}>
      <h3 className="text-lg font-semibold">New {kind} assignment</h3>
      <div className="grid gap-5 sm:grid-cols-2">
        {kind === "employment" && (
          <>
            {lookupSelect("departmentId", "Department", departments)}
            {lookupSelect("designationId", "Designation", designations)}
            {lookupSelect("workLocationId", "Work location", locations)}
            <Field
              label="Employment type"
              htmlFor="employment-type"
              error={errors.employmentType?.message}
            >
              <input
                aria-invalid={!!errors.employmentType}
                aria-describedby={
                  errors.employmentType ? "employment-type-error" : undefined
                }
                className="text-input"
                id="employment-type"
                maxLength={40}
                placeholder="For example, full-time"
                {...register("employmentType")}
              />
            </Field>
          </>
        )}
        {kind === "approver" && (
          <Field label="Request type" htmlFor="request-kind">
            <select
              className="text-input"
              id="request-kind"
              {...register("requestKind")}
            >
              <option value="Leave">Leave</option>
              <option value="AttendanceCorrection">
                Attendance correction
              </option>
            </select>
          </Field>
        )}
        {kind !== "employment" && (
          <Field label="Search eligible people" htmlFor="candidate-search">
            <input
              className="text-input"
              id="candidate-search"
              maxLength={100}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </Field>
        )}
        {kind === "manager" && (
          <Field
            label="Reporting manager"
            htmlFor="manager-choice"
            error={errors.managerEmployeeId?.message}
          >
            <select
              aria-invalid={!!errors.managerEmployeeId}
              aria-describedby={
                errors.managerEmployeeId ? "manager-choice-error" : undefined
              }
              className="text-input"
              id="manager-choice"
              {...register("managerEmployeeId")}
            >
              <option value="">Select a manager…</option>
              {candidates.data?.items
                .filter((item) => item.id !== employee.id)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.firstName} {item.lastName} ({item.employeeCode})
                  </option>
                ))}
            </select>
          </Field>
        )}
        {kind === "approver" && (
          <Field
            label="Approver"
            htmlFor="approver-choice"
            error={errors.approverUserId?.message}
          >
            <select
              aria-invalid={!!errors.approverUserId}
              aria-describedby={
                errors.approverUserId ? "approver-choice-error" : undefined
              }
              className="text-input"
              id="approver-choice"
              {...register("approverUserId")}
            >
              <option value="">Select an approver…</option>
              {approvers.data
                ?.filter((item) => item.id !== employee.userId)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.displayName} ({item.email})
                  </option>
                ))}
            </select>
          </Field>
        )}
        <Field
          label="Effective from"
          htmlFor="effective-from"
          error={errors.effectiveFrom?.message}
        >
          <input
            aria-invalid={!!errors.effectiveFrom}
            aria-describedby={
              errors.effectiveFrom ? "effective-from-error" : undefined
            }
            id="effective-from"
            className="text-input"
            type="date"
            {...register("effectiveFrom")}
          />
        </Field>
        <Field
          label="Effective to (exclusive, optional)"
          htmlFor="effective-to"
          error={errors.effectiveTo?.message}
        >
          <input
            aria-invalid={!!errors.effectiveTo}
            aria-describedby={
              errors.effectiveTo ? "effective-to-error" : undefined
            }
            id="effective-to"
            className="text-input"
            type="date"
            {...register("effectiveTo")}
          />
        </Field>
      </div>
      {kind !== "employment" && (
        <p className="text-sm text-stone-600">
          Search by name or email to narrow the available candidates. Approvers
          must already have permission to approve this request type.
        </p>
      )}
      {candidates.isError && kind === "manager" && (
        <PeopleError error={candidates.error} />
      )}
      {approvers.isError && kind === "approver" && (
        <PeopleError error={approvers.error} />
      )}
      {mutation.isError && <PeopleError error={mutation.error} />}
      <div className="flex flex-wrap gap-3">
        <button
          className="primary-button"
          disabled={mutation.isPending}
          type="submit"
        >
          {mutation.isPending ? "Saving…" : "Save assignment"}
        </button>
        <button className="secondary-button" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function EndForm({
  employee,
  target,
  onSaved,
  onCancel,
}: {
  employee: Employee;
  target: { kind: Kind; id: string; from: string };
  onSaved: () => void;
  onCancel: () => void;
}) {
  const client = useQueryClient();
  const [end, setEnd] = useState("");
  const mutation = useMutation({
    mutationFn: () =>
      endAssignment(employee.id, target.kind, target.id, end, employee.version),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: peopleKey });
      onSaved();
    },
  });
  return (
    <form
      className="auth-panel mt-5 space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate();
      }}
    >
      <h3 className="text-lg font-semibold">End {target.kind} assignment</h3>
      <Field label="Effective to (exclusive)" htmlFor="end-assignment">
        <input
          id="end-assignment"
          className="text-input max-w-xs"
          type="date"
          required
          min={target.from}
          value={end}
          onChange={(event) => setEnd(event.target.value)}
        />
      </Field>
      {mutation.isError && <PeopleError error={mutation.error} />}
      <div className="flex gap-3">
        <button
          className="primary-button"
          type="submit"
          disabled={mutation.isPending || !end || end <= target.from}
        >
          Save end date
        </button>
        <button className="secondary-button" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
