export const deriveBlockerLifecycle = ({
  storedEntry,
  blockerType,
  blockerDescription,
  blockerAssigneeId,
}) => {
  const nextDescription = blockerType === "none" ? "" : blockerDescription;
  const nextAssigneeId = blockerType === "team" ? blockerAssigneeId : "";
  const storedType = storedEntry?.blockerType || "none";
  const definitionChanged = Boolean(storedEntry) && (
    storedType !== blockerType ||
    (storedEntry?.blockerDescription || "") !== nextDescription ||
    String(storedEntry?.blockerAssigneeId || "") !== String(nextAssigneeId)
  );
  const storedStatus = storedEntry?.blockerStatus || "open";
  const status = blockerType === "none"
    ? "resolved"
    : storedType === "none" || (storedStatus === "resolved" && definitionChanged)
      ? "open"
      : storedStatus;
  const preserveResolution = status === "resolved" && !definitionChanged;

  return {
    description: nextDescription,
    assigneeId: nextAssigneeId,
    status,
    readAt:
      storedEntry?.blockerAssigneeId &&
      String(storedEntry.blockerAssigneeId) === String(nextAssigneeId)
        ? storedEntry?.blockerReadAt || null
        : null,
    statusUpdatedAt: storedEntry?.blockerStatusUpdatedAt || null,
    resolvedAt: preserveResolution ? storedEntry?.blockerResolvedAt || null : null,
    resolvedBy: preserveResolution ? storedEntry?.blockerResolvedBy || "" : "",
    resolutionNote: preserveResolution ? storedEntry?.blockerResolutionNote || "" : "",
  };
};
