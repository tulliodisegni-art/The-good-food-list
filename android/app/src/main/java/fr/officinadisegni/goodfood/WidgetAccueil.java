package fr.officinadisegni.goodfood;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Widget Cozy Spots (écran d'accueil Android) : 3 adresses ouvertes près de toi.
 *  Mêmes données que le widget iPhone (donnees.json écrit par WidgetPlugin) ; le widget recalcule lui-même
 *  ce qui est ouvert, toutes les 30 minutes (alarme non urgente, sans réveiller le téléphone). */
public class WidgetAccueil extends AppWidgetProvider {

    static void majTous(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        int[] ids = m.getAppWidgetIds(new ComponentName(ctx, WidgetAccueil.class));
        if (ids.length > 0) new WidgetAccueil().onUpdate(ctx, m, ids);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager m, int[] ids) {
        List<JSONObject> lieux = ouvertsProches(ctx);
        for (int id : ids) m.updateAppWidget(id, vue(ctx, lieux));
        programmer(ctx);
    }

    @Override
    public void onDisabled(Context ctx) {
        AlarmManager a = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (a != null) a.cancel(alarme(ctx));
    }

    private static PendingIntent alarme(Context ctx) {
        Intent i = new Intent(ctx, WidgetAccueil.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        int[] ids = AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, WidgetAccueil.class));
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        return PendingIntent.getBroadcast(ctx, 7, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void programmer(Context ctx) {
        AlarmManager a = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (a == null) return;
        long demiHeure = 30 * 60 * 1000L;
        a.setInexactRepeating(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + demiHeure, demiHeure, alarme(ctx));
    }

    // Horaires : 7 jours du lundi au dimanche, « 12:00-14:30,19:00-22:30 » ou « » (fermé). Même calcul que plus.js.
    private static int minutes(String t) {
        String[] p = t.trim().split(":");
        if (p.length != 2) return -1;
        try { return Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]); } catch (Exception e) { return -1; }
    }

    private static List<int[]> creneaux(String s) {
        List<int[]> r = new ArrayList<>();
        for (String c : s.split(",")) {
            String[] p = c.trim().split("-");
            if (p.length != 2) continue;
            int a = minutes(p[0]), b = minutes(p[1]);
            if (a < 0 || b < 0) continue;
            if (b <= a) b += 1440;
            r.add(new int[]{a, b});
        }
        return r;
    }

    static boolean ouvert(JSONObject l, Calendar c) {
        JSONArray oh = l.optJSONArray("oh");
        if (oh == null || oh.length() != 7) return false;
        int jour = (c.get(Calendar.DAY_OF_WEEK) + 5) % 7;
        int m = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        for (int[] s : creneaux(oh.optString(jour, ""))) if (m >= s[0] && m < s[1]) return true;
        for (int[] s : creneaux(oh.optString((jour + 6) % 7, "")))
            if (s[1] > 1440 && m >= s[0] - 1440 && m < s[1] - 1440) return true;
        return false;
    }

    private static String distLisible(int m) {
        if (m < 0) return "";
        if (m < 950) return Math.max(50, Math.round(m / 50f) * 50) + " m";
        return String.format(java.util.Locale.FRANCE, "%.1f km", m / 1000f);
    }

    private static List<JSONObject> ouvertsProches(Context ctx) {
        List<JSONObject> res = new ArrayList<>();
        try {
            File f = new File(WidgetPlugin.dossier(ctx), "donnees.json");
            if (!f.exists()) return res;
            JSONObject d = new JSONObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8));
            JSONArray p = d.optJSONArray("proches");
            if (p == null) return res;
            Calendar c = Calendar.getInstance();
            for (int i = 0; i < p.length() && res.size() < 3; i++) {
                JSONObject l = p.getJSONObject(i);
                if (ouvert(l, c)) res.add(l);
            }
        } catch (Exception ignore) {}
        return res;
    }

    private static PendingIntent ouvrir(Context ctx, String id, int code) {
        Uri u = id == null || id.isEmpty() ? Uri.parse("cozyspots://ouvrir")
                : new Uri.Builder().scheme("cozyspots").authority("lieu").appendQueryParameter("id", id).build();
        Intent i = new Intent(Intent.ACTION_VIEW, u, ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static RemoteViews vue(Context ctx, List<JSONObject> lieux) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_accueil);
        v.setOnClickPendingIntent(R.id.w_racine, ouvrir(ctx, null, 0));
        int[] lignes = {R.id.w_l1, R.id.w_l2, R.id.w_l3};
        int[] photos = {R.id.w_p1, R.id.w_p2, R.id.w_p3};
        int[] noms = {R.id.w_n1, R.id.w_n2, R.id.w_n3};
        int[] sous = {R.id.w_s1, R.id.w_s2, R.id.w_s3};
        v.setViewVisibility(R.id.w_vide, lieux.isEmpty() ? View.VISIBLE : View.GONE);
        for (int i = 0; i < 3; i++) {
            if (i >= lieux.size()) { v.setViewVisibility(lignes[i], View.GONE); continue; }
            JSONObject l = lieux.get(i);
            v.setViewVisibility(lignes[i], View.VISIBLE);
            v.setTextViewText(noms[i], l.optString("nom"));
            String g = l.optString("genre", ""), dist = distLisible(l.optInt("dist", -1));
            if ("null".equals(g)) g = "";
            v.setTextViewText(sous[i], g.isEmpty() ? dist : dist.isEmpty() ? g : g + ", " + dist);
            Bitmap b = null;
            String ph = l.optString("photo", "");
            if (!ph.isEmpty() && !"null".equals(ph)) {
                File f = new File(WidgetPlugin.dossier(ctx), ph);
                if (f.exists()) b = BitmapFactory.decodeFile(f.getPath());
            }
            if (b != null) v.setImageViewBitmap(photos[i], b); else v.setImageViewResource(photos[i], R.drawable.widget_sans_photo);
            v.setOnClickPendingIntent(lignes[i], ouvrir(ctx, l.optString("id"), i + 1));
        }
        return v;
    }
}
