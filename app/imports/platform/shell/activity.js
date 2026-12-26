// The edits and comments of a project, day by day: bars, and one line of
// text. (The pages without the shell have a line chart of the samples:
// client/templates/projects/project_activity_viz.)
import { Meteor } from 'meteor/meteor';
import { Template } from 'meteor/templating';
import * as echarts from 'echarts/core';
import { BarChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import moment from 'moment';
import { i18n } from 'meteor/universe:i18n';
import { getLanguage } from '/client/lib/i18n.js';
import { ProjectStats } from '/lib/collections/projectstats.js';

echarts.use([BarChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);

const DAY = 'YYYY-MM-DD';
const shown = day => moment(day, DAY).format('DD-MM-YYYY');

// { days, edits, comments, totals } of a project's statistics: every day from
// the first to the last one with something, in the user's time; the samples
// (dataByTopic: 1 the edits, 2 the comments) of a day are added up
export const activityByDay = function(stats) {
    const count = [1, 2].map(function(id) {
        const topic = ((stats && stats.dataByTopic) || []).find(entry => entry.topic === id);
        const byDay = {};
        ((topic && topic.dates) || []).forEach(function(sample) {
            const day = moment(sample.date).format(DAY);
            byDay[day] = (byDay[day] || 0) + sample.value;
        });
        return byDay;
    });
    const used = count.flatMap(Object.keys).sort();
    const days = [];
    if (used.length) {
        const last = used[used.length - 1];
        for (let day = moment(used[0], DAY); day.format(DAY) <= last; day.add(1, 'day')) days.push(day.format(DAY));
    }
    const [edits, comments] = count.map(byDay => days.map(day => byDay[day] || 0));
    const total = values => values.reduce((sum, value) => sum + value, 0);
    return { days: days, edits: edits, comments: comments, totals: { edits: total(edits), comments: total(comments) } };
};

const activity = projectId => activityByDay(ProjectStats.findOne({ projectId: projectId }));

Template.ShellActivity.onCreated(function() {
    this.subscribe('projectstats');
});

Template.ShellActivity.helpers({
    summary: function() {
        getLanguage();
        const { days, totals } = activity(this._id);
        if (!days.length) return i18n.__('shell_activity_none');
        const dates = { from: shown(days[0]), to: shown(days[days.length - 1]) };
        return i18n.__('shell_activity_totals', totals) + ' ' + i18n.__(days.length > 1 ? 'shell_activity_dates' : 'shell_activity_date', dates);
    }
});

Template.ShellActivity.onRendered(function() {
    const instance = this;
    const container = instance.find('.omp-shell-activity');
    const style = getComputedStyle(container);
    const colour = name => style.getPropertyValue(name).trim();
    const text = { color: style.color, fontFamily: style.fontFamily };
    const line = { lineStyle: { color: colour('--color-base-300') } };
    const chart = echarts.init(container);
    chart.setOption({
        // The edits in the edit buttons' colour, the comments in the discuss buttons'
        color: [colour('--omp-color-edit'), colour('--omp-color-discuss')],
        textStyle: text,
        grid: { left: 5, right: 5, top: 30, bottom: 5, containLabel: true },
        legend: { top: 0, left: 0, textStyle: text },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: text },
        xAxis: { type: 'category', axisLine: line, axisTick: { show: false }, axisLabel: { color: text.color, hideOverlap: true } },
        yAxis: { type: 'value', minInterval: 1, axisLabel: { color: text.color }, splitLine: line }
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(container);
    instance.autorun(function() {
        getLanguage();
        const { days, edits, comments } = activity(Template.currentData()._id);
        const bars = (name, data) => ({ type: 'bar', name: i18n.__(name), data: data, barMaxWidth: 24 });
        chart.setOption({ xAxis: { data: days.map(shown) }, series: [bars('shell_edits', edits), bars('shell_comments', comments)] });
    });
    instance.view.onViewDestroyed(function() {
        observer.disconnect();
        chart.dispose();
    });
});
