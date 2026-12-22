export const LEAD_SOURCE_PLATFORMS = [
  "小红书",
  "抖音",
  "闲鱼",
  "淘宝",
  "即梦",
  "可灵",
  "海螺",
  "视频号",
  "B站",
  "公众号",
  "X / Twitter",
  "私域 / 老客",
  "其他",
];

const toNonNegativeInt = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
};

const toEditableNumber = (value) => {
  if (value === "" || value === null || value === undefined) return "";
  return toNonNegativeInt(value);
};

export const createEmptyLeadFunnel = () => ({
  noLeads: false,
  inquiries: [],
  conversions: [],
});

export const getLeadMemberName = (memberId, members = []) => {
  if (!memberId) return "";
  return members.find((item) => String(item.id) === String(memberId))?.name || "";
};

export const normalizeLeadFunnel = (entry) => {
  if (!entry) return createEmptyLeadFunnel();

  if (entry.leadFunnel && typeof entry.leadFunnel === "object") {
    const raw = entry.leadFunnel;
    const inquiries = Array.isArray(raw.inquiries)
      ? raw.inquiries
          .filter((item) => item && String(item.platform || "").trim())
          .map((item, index) => ({
            id: item.id || `inq-${index}-${String(item.platform).trim()}`,
            platform: String(item.platform).trim(),
            count: toEditableNumber(item.count),
            note: String(item.note || ""),
          }))
      : [];

    const conversions = Array.isArray(raw.conversions)
      ? raw.conversions
          .filter((item) => item && String(item.platform || "").trim())
          .map((item, index) => ({
            id: item.id || `conv-${index}-${String(item.platform).trim()}`,
            platform: String(item.platform).trim(),
            sourceMemberId: item.sourceMemberId ? String(item.sourceMemberId) : "",
            wechatAdded: toEditableNumber(item.wechatAdded),
            deals: toEditableNumber(item.deals),
            note: String(item.note || ""),
          }))
      : [];

    return {
      noLeads: Boolean(raw.noLeads) && !inquiries.length && !conversions.length,
      inquiries,
      conversions,
    };
  }

  // Backward-compatible migration from legacy `entry.leadMetrics` array
  if (Array.isArray(entry.leadMetrics) && entry.leadMetrics.length > 0) {
    const inquiries = [];
    const conversions = [];

    entry.leadMetrics.forEach((item, index) => {
      const platform = String(item?.platform || "").trim();
      if (!platform) return;
      const inqCount = toNonNegativeInt(item.inquiries);
      const wechatAdded = toNonNegativeInt(item.wechatAdded);
      const deals = toNonNegativeInt(item.deals);
      const wechatOwner = item.wechatSourceMemberId ? String(item.wechatSourceMemberId) : "";
      const dealOwner = item.dealSourceMemberId ? String(item.dealSourceMemberId) : "";
      const note = String(item.note || "").trim();

      if (inqCount > 0 || (wechatAdded === 0 && deals === 0)) {
        inquiries.push({
          id: item.id ? `${item.id}-inq` : `inq-legacy-${index}`,
          platform,
          count: inqCount,
          note: wechatAdded === 0 && deals === 0 ? note : "",
        });
      }

      if (wechatAdded > 0 || deals > 0) {
        if (wechatAdded > 0 && deals > 0 && wechatOwner && dealOwner && wechatOwner !== dealOwner) {
          conversions.push({
            id: `${item.id || index}-wx`,
            platform,
            sourceMemberId: wechatOwner,
            wechatAdded,
            deals: 0,
            note,
          });
          conversions.push({
            id: `${item.id || index}-deal`,
            platform,
            sourceMemberId: dealOwner,
            wechatAdded: 0,
            deals,
            note,
          });
        } else {
          conversions.push({
            id: item.id ? `${item.id}-conv` : `conv-legacy-${index}`,
            platform,
            sourceMemberId: wechatOwner || dealOwner || "",
            wechatAdded,
            deals,
            note,
          });
        }
      }
    });

    return { noLeads: false, inquiries, conversions };
  }

  return createEmptyLeadFunnel();
};

export const sanitizeLeadFunnelForSave = (funnel) => {
  const safe = funnel || createEmptyLeadFunnel();
  const inquiries = (safe.inquiries || [])
    .filter((item) => String(item.platform || "").trim())
    .map((item) => ({
      id: item.id,
      platform: String(item.platform).trim(),
      count: toNonNegativeInt(item.count),
      note: String(item.note || "").trim(),
    }));

  const conversions = (safe.conversions || [])
    .filter((item) => String(item.platform || "").trim())
    .map((item) => ({
      id: item.id,
      platform: String(item.platform).trim(),
      sourceMemberId: item.sourceMemberId ? String(item.sourceMemberId) : "",
      wechatAdded: toNonNegativeInt(item.wechatAdded),
      deals: toNonNegativeInt(item.deals),
      note: String(item.note || "").trim(),
    }));

  const noLeads = Boolean(safe.noLeads) && !inquiries.length && !conversions.length;
  return { noLeads, inquiries, conversions };
};

export const hasLeadFunnelContent = (funnel) => {
  if (!funnel) return false;
  return Boolean(
    funnel.noLeads ||
      (funnel.inquiries && funnel.inquiries.length > 0) ||
      (funnel.conversions && funnel.conversions.length > 0)
  );
};

export const summarizeLeadFunnel = (funnel) => {
  const safe = funnel || createEmptyLeadFunnel();
  const inquiries = (safe.inquiries || []).reduce((sum, item) => sum + toNonNegativeInt(item.count), 0);
  const wechatAdded = (safe.conversions || []).reduce((sum, item) => sum + toNonNegativeInt(item.wechatAdded), 0);
  const deals = (safe.conversions || []).reduce((sum, item) => sum + toNonNegativeInt(item.deals), 0);
  return { inquiries, wechatAdded, deals };
};

export const calcRate = (numerator, denominator) => {
  if (!denominator || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 100);
};

export const buildLeadFunnelSummary = ({ todayEntries, members, formatEntryTime }) => {
  const platformMap = new Map();
  const ownerMap = new Map();
  let totalInquiries = 0;
  let totalWechatAdded = 0;
  let totalDeals = 0;

  const ensurePlatform = (platform) => {
    if (!platformMap.has(platform)) {
      platformMap.set(platform, {
        platform,
        inquiries: 0,
        wechatAdded: 0,
        deals: 0,
        inquiryContributors: [],
        conversionContributors: [],
      });
    }
    return platformMap.get(platform);
  };

  const ensureOwner = (ownerKey, memberObj, fallbackName) => {
    if (!ownerMap.has(ownerKey)) {
      ownerMap.set(ownerKey, {
        key: ownerKey,
        member: memberObj || null,
        name: memberObj?.name || fallbackName,
        isUnassigned: !memberObj,
        inquiries: 0,
        wechatAdded: 0,
        deals: 0,
        platforms: new Set(),
        details: [],
      });
    }
    return ownerMap.get(ownerKey);
  };

  const memberRows = members.map((member) => {
    const entry = todayEntries.find((record) => String(record.memberId) === String(member.id));
    const funnel = normalizeLeadFunnel(entry);
    const hasRecords = funnel.inquiries.length > 0 || funnel.conversions.length > 0;
    const isSubmitted = entry?.submissionStatus === "submitted";
    const totals = summarizeLeadFunnel(funnel);

    let status = "未填写";
    if (entry && (hasRecords || funnel.noLeads)) {
      if (!isSubmitted) {
        status = "草稿";
      } else if (funnel.noLeads && !hasRecords) {
        status = "无咨询";
      } else {
        status = "已填写";
      }
    }

    if (isSubmitted && hasRecords) {
      totalInquiries += totals.inquiries;
      totalWechatAdded += totals.wechatAdded;
      totalDeals += totals.deals;

      // 1) Attribute inquiries to recorder (the person who received consultations on their accounts)
      funnel.inquiries.forEach((item) => {
        const count = toNonNegativeInt(item.count);
        const p = ensurePlatform(item.platform);
        p.inquiries += count;
        p.inquiryContributors.push({
          memberId: member.id,
          memberName: member.name,
          count,
        });

        const owner = ensureOwner(String(member.id), member, member.name);
        owner.inquiries += count;
        owner.platforms.add(item.platform);
      });

      // 2) Attribute WeChat & Deals to chosen sourceMemberId (or "unassigned" if blank)
      funnel.conversions.forEach((item) => {
        const wechatAdded = toNonNegativeInt(item.wechatAdded);
        const deals = toNonNegativeInt(item.deals);
        const sourceMember = item.sourceMemberId
          ? members.find((m) => String(m.id) === String(item.sourceMemberId))
          : null;

        const p = ensurePlatform(item.platform);
        p.wechatAdded += wechatAdded;
        p.deals += deals;
        p.conversionContributors.push({
          recorderName: member.name,
          sourceName: sourceMember?.name || "未选来源",
          wechatAdded,
          deals,
        });

        const ownerKey = sourceMember ? String(sourceMember.id) : "__unassigned__";
        const owner = ensureOwner(ownerKey, sourceMember, "未选咨询来源");
        owner.wechatAdded += wechatAdded;
        owner.deals += deals;
        owner.platforms.add(item.platform);
        owner.details.push({
          platform: item.platform,
          recorderName: member.name,
          wechatAdded,
          deals,
          note: item.note,
        });
      });
    }

    return {
      member,
      entry,
      status,
      time: entry?.updatedAt ? formatEntryTime(entry.updatedAt) : "—",
      funnel,
      hasRecords,
      ...totals,
    };
  });

  const byPlatform = [...platformMap.values()]
    .map((item) => ({
      ...item,
      wechatRate: calcRate(item.wechatAdded, item.inquiries),
      dealRate: calcRate(item.deals, item.wechatAdded || item.inquiries),
    }))
    .sort((a, b) => b.inquiries - a.inquiries || b.wechatAdded - a.wechatAdded || b.deals - a.deals);

  const ownerRows = [...ownerMap.values()]
    .map((item) => ({
      ...item,
      platforms: [...item.platforms],
      wechatRate: calcRate(item.wechatAdded, item.inquiries),
      dealRate: calcRate(item.deals, item.wechatAdded || item.inquiries),
    }))
    .sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) return Number(a.isUnassigned) - Number(b.isUnassigned);
      return b.deals - a.deals || b.wechatAdded - a.wechatAdded || b.inquiries - a.inquiries;
    });

  const activeFilledCount = memberRows.filter((row) => row.status === "已填写").length;
  const noLeadsCount = memberRows.filter((row) => row.status === "无咨询").length;
  const filledCount = activeFilledCount + noLeadsCount;
  const draftCount = memberRows.filter((row) => row.status === "草稿").length;
  const unfilledCount = memberRows.filter((row) => row.status === "未填写").length;

  return {
    totals: {
      inquiries: totalInquiries,
      wechatAdded: totalWechatAdded,
      deals: totalDeals,
      wechatRate: calcRate(totalWechatAdded, totalInquiries),
      dealRateFromWechat: calcRate(totalDeals, totalWechatAdded),
      dealRateFromInquiry: calcRate(totalDeals, totalInquiries),
    },
    memberRows,
    ownerRows,
    byPlatform,
    filledCount,
    activeFilledCount,
    noLeadsCount,
    draftCount,
    unfilledCount,
  };
};

export const buildLeadTrendData = ({ entries, members, dateKeys }) => {
  const dateIndex = new Map(dateKeys.map((date, idx) => [date, idx]));
  const daily = dateKeys.map((date) => ({
    date,
    label: `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`,
    inquiries: 0,
    wechatAdded: 0,
    deals: 0,
  }));

  const platformTotals = new Map();
  const ownerTotals = new Map();

  (entries || [])
    .filter((entry) => entry.submissionStatus === "submitted" && dateIndex.has(entry.date))
    .forEach((entry) => {
      const funnel = normalizeLeadFunnel(entry);
      const idx = dateIndex.get(entry.date);
      const recorder = members.find((m) => String(m.id) === String(entry.memberId));

      funnel.inquiries.forEach((item) => {
        const count = toNonNegativeInt(item.count);
        daily[idx].inquiries += count;

        const p = platformTotals.get(item.platform) || {
          platform: item.platform,
          inquiries: 0,
          wechatAdded: 0,
          deals: 0,
        };
        p.inquiries += count;
        platformTotals.set(item.platform, p);

        if (recorder) {
          const o = ownerTotals.get(String(recorder.id)) || {
            key: String(recorder.id),
            member: recorder,
            name: recorder.name,
            inquiries: 0,
            wechatAdded: 0,
            deals: 0,
          };
          o.inquiries += count;
          ownerTotals.set(String(recorder.id), o);
        }
      });

      funnel.conversions.forEach((item) => {
        const wechatAdded = toNonNegativeInt(item.wechatAdded);
        const deals = toNonNegativeInt(item.deals);
        daily[idx].wechatAdded += wechatAdded;
        daily[idx].deals += deals;

        const p = platformTotals.get(item.platform) || {
          platform: item.platform,
          inquiries: 0,
          wechatAdded: 0,
          deals: 0,
        };
        p.wechatAdded += wechatAdded;
        p.deals += deals;
        platformTotals.set(item.platform, p);

        const sourceMember = item.sourceMemberId
          ? members.find((m) => String(m.id) === String(item.sourceMemberId))
          : null;
        const ownerKey = sourceMember ? String(sourceMember.id) : "__unassigned__";
        const o = ownerTotals.get(ownerKey) || {
          key: ownerKey,
          member: sourceMember,
          name: sourceMember?.name || "未选咨询来源",
          isUnassigned: !sourceMember,
          inquiries: 0,
          wechatAdded: 0,
          deals: 0,
        };
        o.wechatAdded += wechatAdded;
        o.deals += deals;
        ownerTotals.set(ownerKey, o);
      });
    });

  const totals = daily.reduce(
    (acc, row) => ({
      inquiries: acc.inquiries + row.inquiries,
      wechatAdded: acc.wechatAdded + row.wechatAdded,
      deals: acc.deals + row.deals,
    }),
    { inquiries: 0, wechatAdded: 0, deals: 0 }
  );

  return {
    dateKeys,
    daily,
    totals: {
      ...totals,
      wechatRate: calcRate(totals.wechatAdded, totals.inquiries),
      dealRate: calcRate(totals.deals, totals.wechatAdded || totals.inquiries),
    },
    byPlatform: [...platformTotals.values()].sort(
      (a, b) => b.inquiries - a.inquiries || b.deals - a.deals
    ),
    byOwner: [...ownerTotals.values()].sort((a, b) => {
      if (Boolean(a.isUnassigned) !== Boolean(b.isUnassigned)) {
        return Number(Boolean(a.isUnassigned)) - Number(Boolean(b.isUnassigned));
      }
      return b.deals - a.deals || b.wechatAdded - a.wechatAdded || b.inquiries - a.inquiries;
    }),
  };
};

export const getLeadPlatformsFromEntry = (entry) => {
  const funnel = normalizeLeadFunnel(entry);
  const set = new Set();
  funnel.inquiries.forEach((item) => set.add(item.platform));
  funnel.conversions.forEach((item) => set.add(item.platform));
  return [...set];
};

export const getLeadSearchableText = (entry, members = []) => {
  const funnel = normalizeLeadFunnel(entry);
  const parts = [];
  if (funnel.noLeads) parts.push("无咨询");
  funnel.inquiries.forEach((item) => {
    parts.push(item.platform, item.note);
  });
  funnel.conversions.forEach((item) => {
    parts.push(item.platform, getLeadMemberName(item.sourceMemberId, members), item.note);
  });
  return parts.filter(Boolean).join(" ");
};

export const formatLeadSummaryCompact = (entry) => {
  const funnel = normalizeLeadFunnel(entry);
  if (funnel.noLeads && !funnel.inquiries.length && !funnel.conversions.length) {
    return "无咨询";
  }
  if (!funnel.inquiries.length && !funnel.conversions.length) {
    return "";
  }
  const totals = summarizeLeadFunnel(funnel);
  return `咨询 ${totals.inquiries} · 微信 ${totals.wechatAdded} · 成交 ${totals.deals}`;
};

export const formatLeadCsvFields = (entry, members = []) => {
  const funnel = normalizeLeadFunnel(entry);
  const totals = summarizeLeadFunnel(funnel);
  if (funnel.noLeads && !funnel.inquiries.length && !funnel.conversions.length) {
    return { inquiries: 0, wechatAdded: 0, deals: 0, detailText: "今日无咨询与成交" };
  }
  const parts = [];
  funnel.inquiries.forEach((item) => {
    parts.push(
      `[咨询] ${item.platform} ${toNonNegativeInt(item.count)}人${item.note ? `（${item.note}）` : ""}`
    );
  });
  funnel.conversions.forEach((item) => {
    const ownerName = getLeadMemberName(item.sourceMemberId, members);
    parts.push(
      `[转化] ${item.platform}${ownerName ? `·来自${ownerName}` : ""} 进微信 ${toNonNegativeInt(item.wechatAdded)}人 / 成交 ${toNonNegativeInt(item.deals)}单${item.note ? `（${item.note}）` : ""}`
    );
  });
  return {
    inquiries: totals.inquiries,
    wechatAdded: totals.wechatAdded,
    deals: totals.deals,
    detailText: parts.join("；"),
  };
};

export const formatLeadMarkdownLines = (entry, members = [], cleanInline = (v) => String(v || "").trim()) => {
  const funnel = normalizeLeadFunnel(entry);
  if (funnel.noLeads && !funnel.inquiries.length && !funnel.conversions.length) {
    return ["  - 已确认当天无咨询与成交"];
  }
  const lines = [];
  funnel.inquiries.forEach((item) => {
    lines.push(
      `  - [收到咨询] ${item.platform}：${toNonNegativeInt(item.count)} 人${
        item.note ? `；备注：${cleanInline(item.note)}` : ""
      }`
    );
  });
  funnel.conversions.forEach((item) => {
    const ownerName = getLeadMemberName(item.sourceMemberId, members);
    lines.push(
      `  - [进微信/成交] ${item.platform}${ownerName ? `（来自 ${ownerName} 的咨询）` : "（未选咨询来源）"}：进微信 ${toNonNegativeInt(item.wechatAdded)} 人；成交 ${toNonNegativeInt(item.deals)} 单${
        item.note ? `；备注：${cleanInline(item.note)}` : ""
      }`
    );
  });
  return lines.length ? lines : ["  - 无"];
};
