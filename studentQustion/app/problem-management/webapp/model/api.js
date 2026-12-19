sap.ui.define([], function() {
  "use strict";
  const root = "/odata/v4/student/";
  async function request(url, options = {}) {
    const r = await fetch(url, { ...options, cache: "no-store" });
    if (!r.ok) {
      let body; try { body = await r.json(); } catch (_) {}
      throw new Error(body?.error?.message || "通信エラー（" + r.status + "）");
    }
    return r.json();
  }
  function quote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
  async function collection(name, params = {}) {
    const url = root + name + "?" + Object.entries(params).map(([k,v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");
    let data = await request(url), rows = data.value;
    while (data["@odata.nextLink"]) {
      const next = new URL(data["@odata.nextLink"], new URL(url, location.origin));
      if (next.origin !== location.origin) throw new Error("不正なページURLです。");
      data = await request(next.href);
      rows = rows.concat(data.value);
    }
    return rows;
  }
  function action(name, payload) {
    return request(root + name, { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(payload) });
  }
  function categories(courseID) {
    return collection("Categories", { ...(courseID ? {"$filter":"courseID eq " + quote(courseID)} : {}), "$orderby":"courseID,categoryID" });
  }
  function image(id, kind) { return "/api/problems/" + encodeURIComponent(id) + "/image/" + kind; }
  return {
    request, collection, quote, action, categories, image,
    courses: () => collection("Courses", {"$orderby":"courseID"}),
    users: () => collection("Users", {"$orderby":"userID"}),
    categories2: () => collection("Categories2", {"$orderby":"categoryID2"}),
    statuses: () => collection("Statuses", {"$orderby":"statusID"}),
    problem: id => request(root + "Problems(" + encodeURIComponent(quote(id)) + ")"),
    updateImage: (id, kind, form) => request(image(id, kind), {method:"PUT",body:form}),
    register: form => request("/api/problems", {method:"POST",body:form})
  };
});
